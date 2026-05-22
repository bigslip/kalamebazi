import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadWordBanks, pickRandomWord, buildValidGuessesSet, processGuess } from '../../bot/game-server.js';
import { createDb, upsertUser, insertRoom, updateRoom, insertRoomMember, insertGameSession, getGameSession } from '../../bot/db.js';

test('loadWordBanks loads English word banks with solutions and guesses', async () => {
  const banks = await loadWordBanks('en');
  assert.ok(Array.isArray(banks['5'].solutions));
  assert.ok(banks['5'].solutions.length >= 2000);
  assert.ok(Array.isArray(banks['5'].guesses));
  assert.ok(banks['5'].guesses.length >= 10000);
});

test('loadWordBanks loads Persian word banks', async () => {
  const banks = await loadWordBanks('fa');
  assert.ok(Array.isArray(banks['5'].solutions));
  assert.ok(banks['5'].solutions.length >= 500);
});

test('loadWordBanks throws for unknown language', async () => {
  await assert.rejects(
    () => loadWordBanks('xx'),
    /unsupported language/i
  );
});

test('pickRandomWord returns a solution from the word bank', async () => {
  const banks = await loadWordBanks('en');
  const word = pickRandomWord(banks);
  assert.ok(typeof word === 'string');
  assert.ok(banks['5'].solutions.includes(word));
});

test('buildValidGuessesSet returns a Set containing all guesses and solutions', async () => {
  const banks = await loadWordBanks('en');
  const set = buildValidGuessesSet(banks);
  assert.ok(set instanceof Set);
  assert.ok(set.has(banks['5'].solutions[0]));
});

test('processGuess returns scored result for a valid guess', async () => {
  const db = createDb(':memory:');
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'GE1234', creatorId: 1, language: 'en', hardMode: false });
  updateRoom(db, room.id, { status: 'playing', word: 'crane', startedAt: Date.now() });
  insertRoomMember(db, room.id, 1);
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });

  const banks = await loadWordBanks('en');
  const validGuesses = buildValidGuessesSet(banks);

  const result = processGuess(db, session.id, 'crane', 'crane', validGuesses, false);
  assert.equal(result.status, 'won');
  assert.equal(result.guesses.length, 1);
  assert.deepEqual(result.guesses[0].result, ['correct','correct','correct','correct','correct']);
});

test('processGuess returns error for invalid word', async () => {
  const db = createDb(':memory:');
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'GE5678', creatorId: 1, language: 'en', hardMode: false });
  updateRoom(db, room.id, { status: 'playing', word: 'crane', startedAt: Date.now() });
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });

  const banks = await loadWordBanks('en');
  const validGuesses = buildValidGuessesSet(banks);

  const result = processGuess(db, session.id, 'zzzzz', 'crane', validGuesses, false);
  assert.equal(result.error, 'not_in_word_list');
});

test('processGuess returns lost status after 6 wrong guesses', async () => {
  const db = createDb(':memory:');
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'GE9999', creatorId: 1, language: 'en', hardMode: false });
  updateRoom(db, room.id, { status: 'playing', word: 'crane', startedAt: Date.now() });
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });

  const banks = await loadWordBanks('en');
  const validGuesses = buildValidGuessesSet(banks);

  // 6 wrong guesses (slate is a valid word in the word list)
  for (let i = 0; i < 6; i++) {
    processGuess(db, session.id, 'slate', 'crane', validGuesses, false);
  }

  const updated = getGameSession(db, room.id, 1);
  assert.equal(updated.status, 'lost');
});

test('processGuess enforces hard mode - must reuse correct letter', async () => {
  const db = createDb(':memory:');
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'HM1234', creatorId: 1, language: 'en', hardMode: true });
  updateRoom(db, room.id, { status: 'playing', word: 'crane', startedAt: Date.now() });
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });

  const banks = await loadWordBanks('en');
  const validGuesses = buildValidGuessesSet(banks);

  // First guess: 'trace' vs 'crane' — r, a, e are present; no correct positions
  processGuess(db, session.id, 'trace', 'crane', validGuesses, true);

  // Now try a guess that doesn't use 'r' - hard mode should reject
  const result = processGuess(db, session.id, 'light', 'crane', validGuesses, true);
  assert.ok(result.error);
  assert.ok(result.error !== 'not_in_word_list');
});

test('processGuess returns game_already_over for finished session', async () => {
  const db = createDb(':memory:');
  upsertUser(db, { telegramId: 1, username: 'a', firstName: 'A' });
  const room = insertRoom(db, { code: 'OV1234', creatorId: 1, language: 'en', hardMode: false });
  updateRoom(db, room.id, { status: 'playing', word: 'crane', startedAt: Date.now() });
  const session = insertGameSession(db, { roomId: room.id, userId: 1 });

  const banks = await loadWordBanks('en');
  const validGuesses = buildValidGuessesSet(banks);

  // Win the game
  processGuess(db, session.id, 'crane', 'crane', validGuesses, false);

  // Try another guess on a won session
  const result = processGuess(db, session.id, 'slate', 'crane', validGuesses, false);
  assert.equal(result.error, 'game_already_over');
});
