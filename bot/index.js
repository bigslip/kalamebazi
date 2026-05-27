import 'dotenv/config';
import { Telegraf } from 'telegraf';
import { createDb, upsertUser, getUser, getRoom, getRoomMembers, getGameSession, updateGameSession, updateRoom } from './db.js';
import { loadWordBanks, buildValidGuessesSet, processGuess } from './game-server.js';
import { createRoom, joinRoom, startRoom, getActiveRoomForUser, isRoomCreator } from './rooms.js';
import { renderBoard, renderResult, renderRoomStatus } from './render.js';

// ── Startup validation ──────────────────────────────────────────────────────

if (!process.env.BOT_TOKEN) {
  throw new Error('BOT_TOKEN is required. Set it in your .env file.');
}

// ── Database ────────────────────────────────────────────────────────────────

const db = createDb(process.env.DATABASE_PATH ?? './wordly.db');

// ── Word bank cache ─────────────────────────────────────────────────────────

const wordBanksCache = {};
const validGuessesCache = {};

// ── Bot instance ────────────────────────────────────────────────────────────

const bot = new Telegraf(process.env.BOT_TOKEN);
let botInfo;

// ── Helpers ─────────────────────────────────────────────────────────────────

function register(ctx) {
  upsertUser(db, {
    telegramId: ctx.from.id,
    username: ctx.from.username,
    firstName: ctx.from.first_name,
  });
}

function normalizePersian(text) {
  return text
    .replace(/‌/g, '')          // zero-width non-joiner
    .replace(/[ً-ِّ-ٟ]/g, '') // harakat
    .replace(/ك/g, 'ک')        // Arabic kaf → Persian kaf
    .replace(/ي/g, 'ی')        // Arabic ya → Persian ya
    .replace(/ة/g, 'ه')        // ta marbuta → ha
    .replace(/[أإ]/g, 'ا');    // alef+hamza → plain alef
}

async function handleJoinByCode(ctx, code) {
  const activeRoom = getActiveRoomForUser(db, ctx.from.id);
  if (activeRoom) {
    return ctx.reply("You're already in an active game. Use /abandon first.", { parse_mode: 'Markdown' });
  }

  const result = joinRoom(db, code.toUpperCase(), ctx.from.id);

  if (!result.success) {
    if (result.error === 'room_not_found') {
      return ctx.reply(`Room *${code.toUpperCase()}* not found. Check the code and try again.`, { parse_mode: 'Markdown' });
    }
    if (result.error === 'game_already_started') {
      return ctx.reply('This game has already started.', { parse_mode: 'Markdown' });
    }
    if (result.error === 'already_member') {
      return ctx.reply(`You're already in room *${code.toUpperCase()}*.`, { parse_mode: 'Markdown' });
    }
    return ctx.reply('Failed to join the room.', { parse_mode: 'Markdown' });
  }

  const room = result.room;
  const members = getRoomMembers(db, room.id);
  const creator = getUser(db, room.creator_id);
  const creatorName = creator?.first_name ?? 'someone';

  await ctx.reply(
    `✅ Joined room *${code.toUpperCase()}*!\n` +
    `Created by: *${creatorName}*\n` +
    `Players: ${members.length}\n\n` +
    `Waiting for the creator to start the game.`,
    { parse_mode: 'Markdown' }
  );

  try {
    await bot.telegram.sendMessage(
      room.creator_id,
      `👋 *${ctx.from.first_name}* joined your room *${code.toUpperCase()}*! (${members.length} players)\nUse /startgame when everyone is ready.`,
      { parse_mode: 'Markdown' }
    );
  } catch {}
}

async function notifyRoomOfFinish(room, finisher, status, guessCount) {
  const members = getRoomMembers(db, room.id);
  const msg = status === 'won'
    ? `🏆 *${finisher.first_name}* solved it in ${guessCount} guess${guessCount === 1 ? '' : 'es'}!`
    : `❌ *${finisher.first_name}* ran out of guesses.`;
  for (const member of members) {
    if (member.user_id === finisher.id) continue;
    try {
      await bot.telegram.sendMessage(member.user_id, msg, { parse_mode: 'Markdown' });
    } catch {}
  }
}

async function checkRoomFinished(roomId) {
  const sessions = db.prepare('SELECT * FROM game_sessions WHERE room_id = ?').all(roomId);
  const allDone = sessions.every(s => s.status !== 'playing');
  if (!allDone) return;

  const result = db.prepare(
    "UPDATE rooms SET status = 'finished', finished_at = ? WHERE id = ? AND status = 'playing'"
  ).run(Date.now(), roomId);

  if (result.changes === 0) return; // already finished by concurrent call

  // Only reach here if we were first — send summary
  const room = getRoom(db, roomId);
  const members = getRoomMembers(db, roomId);
  const memberData = members.map(m => {
    const session = sessions.find(s => s.user_id === m.user_id);
    const user = getUser(db, m.user_id);
    return {
      firstName: user?.first_name ?? 'Player',
      status: session.status,
      guessCount: JSON.parse(session.guesses).length,
    };
  });

  const summary = `🏁 *Game over!* The word was *${room.word.toUpperCase()}*.\n\n${renderRoomStatus(memberData)}`;
  for (const member of members) {
    try {
      await bot.telegram.sendMessage(member.user_id, summary, { parse_mode: 'Markdown' });
    } catch {}
  }
}

// ── Middleware: DM-only guard ────────────────────────────────────────────────

function dmOnly(ctx, next) {
  if (ctx.chat?.type !== 'private') return;
  return next();
}

// ── Command handlers ─────────────────────────────────────────────────────────

bot.command('start', dmOnly, async (ctx) => {
  register(ctx);

  const payload = ctx.startPayload;
  if (payload && payload.startsWith('room_')) {
    return handleJoinByCode(ctx, payload.slice(5));
  }

  return ctx.reply(
    `👋 Welcome to *Wordly* — multiplayer Wordle!\n\n` +
    `*Commands:*\n` +
    `/newgame — Create a new room (add \`fa\` for Persian, \`hard\` for hard mode)\n` +
    `/join CODE — Join a room by code\n` +
    `/startgame — Start your waiting room\n` +
    `/status — Show your current board\n` +
    `/abandon — Leave your current room\n` +
    `/help — Show this help message`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('help', dmOnly, async (ctx) => {
  return ctx.reply(
    `*Wordly — Multiplayer Wordle*\n\n` +
    `*Commands:*\n` +
    `/newgame — Create a new room (add \`fa\` for Persian, \`hard\` for hard mode)\n` +
    `/join CODE — Join a room by code\n` +
    `/startgame — Start your waiting room\n` +
    `/status — Show your current board\n` +
    `/abandon — Leave your current room\n` +
    `/help — Show this help message`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('newgame', dmOnly, async (ctx) => {
  register(ctx);

  const text = ctx.message.text;
  const args = text.split(/\s+/).slice(1).map(a => a.toLowerCase());
  const language = args.includes('fa') ? 'fa' : 'en';
  const hardMode = args.includes('hard');

  const activeRoom = getActiveRoomForUser(db, ctx.from.id);
  if (activeRoom) {
    return ctx.reply("You're already in an active game. Use /abandon first.", { parse_mode: 'Markdown' });
  }

  const room = createRoom(db, { creatorId: ctx.from.id, language, hardMode });
  const inviteLink = `t.me/${botInfo.username}?start=room_${room.code}`;
  const languageLabel = language === 'fa' ? 'Persian 🇮🇷' : 'English 🇬🇧';
  const hardLabel = hardMode ? ' · Hard mode 🔥' : '';

  return ctx.reply(
    `🎮 Room created!\n\n` +
    `*Code:* \`${room.code}\`\n` +
    `*Language:* ${languageLabel}${hardLabel}\n\n` +
    `*Invite link:*\n${inviteLink}\n\n` +
    `Share this link or code with friends, then use /startgame when everyone is ready.`,
    { parse_mode: 'Markdown' }
  );
});

bot.command('join', dmOnly, async (ctx) => {
  register(ctx);

  const args = ctx.message.text.split(/\s+/).slice(1);
  const code = args[0];

  if (!code) {
    return ctx.reply('Usage: /join CODE', { parse_mode: 'Markdown' });
  }

  return handleJoinByCode(ctx, code);
});

bot.command('startgame', dmOnly, async (ctx) => {
  const waitingRoom = db
    .prepare(
      "SELECT r.* FROM rooms r JOIN room_members rm ON rm.room_id = r.id WHERE rm.user_id = ? AND r.status = 'waiting' ORDER BY r.created_at DESC LIMIT 1"
    )
    .get(ctx.from.id);

  if (!waitingRoom) {
    return ctx.reply("You don't have a waiting room.", { parse_mode: 'Markdown' });
  }

  if (!isRoomCreator(db, waitingRoom.id, ctx.from.id)) {
    return ctx.reply('Only the room creator can start the game.', { parse_mode: 'Markdown' });
  }

  const result = startRoom(db, waitingRoom.id, wordBanksCache[waitingRoom.language]);

  if (!result.success) {
    if (result.error === 'not_enough_players') {
      return ctx.reply('You need at least 2 players.', { parse_mode: 'Markdown' });
    }
    if (result.error === 'already_started') {
      return ctx.reply('Game has already started.', { parse_mode: 'Markdown' });
    }
    return ctx.reply('Failed to start the game.', { parse_mode: 'Markdown' });
  }

  const members = getRoomMembers(db, waitingRoom.id);
  for (const member of members) {
    try {
      await bot.telegram.sendMessage(
        member.user_id,
        `🟩 Game started! The word has *5 letters*.\n\nType your first guess!`,
        { parse_mode: 'Markdown' }
      );
    } catch {}
  }
});

bot.command('status', dmOnly, async (ctx) => {
  const room = getActiveRoomForUser(db, ctx.from.id);
  if (!room) {
    return ctx.reply("Not in an active game.", { parse_mode: 'Markdown' });
  }

  const session = getGameSession(db, room.id, ctx.from.id);
  if (!session) {
    return ctx.reply("No game session found.", { parse_mode: 'Markdown' });
  }

  const guesses = JSON.parse(session.guesses);

  if (guesses.length === 0) {
    return ctx.reply("No guesses yet.", { parse_mode: 'Markdown' });
  }

  return ctx.reply(renderBoard(guesses, 6), { parse_mode: 'Markdown' });
});

bot.command('abandon', dmOnly, async (ctx) => {
  // Check for active (playing) room first
  const activeRoom = getActiveRoomForUser(db, ctx.from.id);
  if (activeRoom) {
    const session = getGameSession(db, activeRoom.id, ctx.from.id);
    if (session) {
      updateGameSession(db, session.id, {
        status: 'abandoned',
        finishedAt: Date.now(),
      });
    }
    const members = getRoomMembers(db, activeRoom.id);
    for (const member of members) {
      if (member.user_id === ctx.from.id) continue;
      try {
        await bot.telegram.sendMessage(
          member.user_id,
          `🚪 *${ctx.from.first_name}* abandoned the game.`,
          { parse_mode: 'Markdown' }
        );
      } catch {}
    }
    await ctx.reply(
      `You abandoned the game. The word was *${activeRoom.word.toUpperCase()}*.`,
      { parse_mode: 'Markdown' }
    );
    await checkRoomFinished(activeRoom.id);
    return;
  }

  // Check for waiting room
  const waitingRoom = db.prepare(`
    SELECT r.* FROM rooms r JOIN room_members rm ON rm.room_id = r.id
    WHERE rm.user_id = ? AND r.status = 'waiting' LIMIT 1
  `).get(ctx.from.id);

  if (!waitingRoom) return ctx.reply("You're not in any room.");

  const waitingMembers = getRoomMembers(db, waitingRoom.id);

  if (isRoomCreator(db, waitingRoom.id, ctx.from.id)) {
    // Cancel the room entirely
    updateRoom(db, waitingRoom.id, { status: 'finished', finishedAt: Date.now() });
    // Notify all other members
    for (const member of waitingMembers) {
      if (member.user_id === ctx.from.id) continue;
      try {
        await bot.telegram.sendMessage(
          member.user_id,
          `❌ Room was cancelled by the creator.`,
          { parse_mode: 'Markdown' }
        );
      } catch {}
    }
    return ctx.reply('You cancelled the room.');
  } else {
    // Non-creator leaves
    db.prepare('DELETE FROM room_members WHERE room_id = ? AND user_id = ?').run(waitingRoom.id, ctx.from.id);
    // Notify creator
    try {
      await bot.telegram.sendMessage(
        waitingRoom.creator_id,
        `🚪 *${ctx.from.first_name}* left the waiting room.`,
        { parse_mode: 'Markdown' }
      );
    } catch {}
    return ctx.reply('Left the waiting room.');
  }
});

// ── Text message handler ─────────────────────────────────────────────────────

bot.on('text', dmOnly, async (ctx) => {
  // Skip commands
  if (ctx.message.text.startsWith('/')) return;

  try {
    const room = getActiveRoomForUser(db, ctx.from.id);
    if (!room) {
      return ctx.reply("Not in an active game.", { parse_mode: 'Markdown' });
    }

    const session = getGameSession(db, room.id, ctx.from.id);
    if (!session || session.status !== 'playing') return;

    // Normalize guess based on language
    let guessWord = ctx.message.text.trim();
    if (room.language === 'fa') {
      guessWord = normalizePersian(guessWord);
    } else {
      guessWord = guessWord.toLowerCase();
    }

    // Validate length (use spread to handle multi-byte/Unicode chars)
    if ([...guessWord].length !== 5) {
      return ctx.reply('Please enter a 5-letter word.', { parse_mode: 'Markdown' });
    }

    const validGuesses = validGuessesCache[room.language];
    const guessResult = processGuess(db, session.id, guessWord, room.word, validGuesses, !!room.hard_mode);

    // Handle errors
    if (guessResult.error) {
      if (guessResult.error === 'not_in_word_list') {
        return ctx.reply('❌ Not in word list.', { parse_mode: 'Markdown' });
      }
      // Hard mode: must use a correct letter in the same position
      if (guessResult.error === 'ERR_MISSING_CORRECT') {
        const detail = guessResult.detail;
        const pos = detail.position + 1;
        const letter = detail.letter.toUpperCase();
        return ctx.reply(
          `🔒 Hard mode: letter *${letter}* must be in position ${pos}.`,
          { parse_mode: 'Markdown' }
        );
      }
      // Hard mode: must include a revealed letter
      if (guessResult.error === 'ERR_MISSING_LETTER') {
        const detail = guessResult.detail;
        const letter = detail.letter.toUpperCase();
        return ctx.reply(
          `🔒 Hard mode: guess must include the letter *${letter}*.`,
          { parse_mode: 'Markdown' }
        );
      }
      return ctx.reply('❌ Invalid guess.', { parse_mode: 'Markdown' });
    }

    // Still playing — show board
    if (guessResult.status === 'playing') {
      return ctx.reply(renderBoard(guessResult.guesses, 6), { parse_mode: 'Markdown' });
    }

    // Game over (won or lost)
    if (guessResult.status === 'won' || guessResult.status === 'lost') {
      await ctx.reply(
        renderResult({
          status: guessResult.status,
          guesses: guessResult.guesses,
          firstName: ctx.from.first_name,
          word: room.word,
        }),
        { parse_mode: 'Markdown' }
      );
      await notifyRoomOfFinish(room, ctx.from, guessResult.status, guessResult.guesses.length);
      await checkRoomFinished(room.id);
    }
  } catch (err) {
    console.error('Text handler error:', err);
    await ctx.reply('Something went wrong. Please try again.');
  }
});

// ── Launch ───────────────────────────────────────────────────────────────────

async function main() {
  wordBanksCache.en = await loadWordBanks('en');
  wordBanksCache.fa = await loadWordBanks('fa');
  validGuessesCache.en = buildValidGuessesSet(wordBanksCache.en);
  validGuessesCache.fa = buildValidGuessesSet(wordBanksCache.fa);
  botInfo = await bot.telegram.getMe();
  bot.launch();
  console.log('Wordly bot started.');
}

main().catch(err => {
  console.error('Fatal error:', err);
  process.exit(1);
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
