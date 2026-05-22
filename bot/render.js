/**
 * Board renderer for the Telegram Wordle bot.
 * Pure functions — takes data, returns formatted strings.
 */

const EMOJI = {
  correct: '🟩',
  present: '🟨',
  absent:  '⬜',
};

const MEDALS = ['🥇', '🥈', '🥉', '🏅'];

/**
 * Convert a result array to an emoji row string.
 * @param {string[]} result - Array of 'correct' | 'present' | 'absent'
 * @returns {string}
 */
function resultToEmojis(result) {
  return result.map(r => EMOJI[r] ?? '⬜').join('');
}

/**
 * Render the current board state.
 * @param {{ word: string, result: string[] }[]} guesses
 * @param {number} maxGuesses
 * @returns {string}
 */
export function renderBoard(guesses, maxGuesses) {
  const rows = guesses.map(({ word, result }) => {
    const emojis = resultToEmojis(result);
    return `${emojis}  ${word.toUpperCase()}`;
  });

  const remaining = maxGuesses - guesses.length;
  if (remaining > 0) {
    rows.push(`${remaining} remaining`);
  }

  return rows.join('\n');
}

/**
 * Render the end-of-game result message.
 * @param {{ status: string, guesses: { word: string, result: string[] }[], firstName: string, word: string }} param0
 * @returns {string}
 */
export function renderResult({ status, guesses, firstName, word }) {
  if (status !== 'won' && status !== 'lost') {
    throw new Error(`renderResult: unexpected status "${status}"`);
  }

  const emojiBoard = guesses.map(({ result }) => resultToEmojis(result)).join('\n');

  if (status === 'won') {
    const count = guesses.length;
    return [
      `🎉 ${firstName} solved it in ${count} guess${count === 1 ? '' : 'es'}!`,
      '',
      emojiBoard,
    ].join('\n');
  }

  // lost
  return [
    `Better luck next time! The word was: ${word.toUpperCase()}`,
    '',
    emojiBoard,
  ].join('\n');
}

/**
 * Render the room standings.
 * @param {{ firstName: string, status: string, guessCount: number }[]} members
 * @returns {string}
 */
export function renderRoomStatus(members) {
  const statusOrder = { won: 0, playing: 1, lost: 2, abandoned: 2 };

  const sorted = [...members].sort((a, b) => {
    const orderDiff = (statusOrder[a.status] ?? 99) - (statusOrder[b.status] ?? 99);
    if (orderDiff !== 0) return orderDiff;
    // Among winners, fewer guesses wins
    if (a.status === 'won') return a.guessCount - b.guessCount;
    return 0;
  });

  let winnerRank = 0;

  const lines = sorted.map(({ firstName, status, guessCount }) => {
    if (status === 'won') {
      const medal = MEDALS[winnerRank] ?? '🏅';
      winnerRank++;
      return `${medal} ${firstName} — ${guessCount} guess${guessCount === 1 ? '' : 'es'}`;
    }
    if (status === 'playing') {
      return `⏳ ${firstName} — ${guessCount} guess${guessCount === 1 ? '' : 'es'} so far`;
    }
    if (status === 'abandoned') {
      return `🚪 ${firstName} — abandoned`;
    }
    // lost
    return `❌ ${firstName} — lost`;
  });

  return lines.join('\n');
}
