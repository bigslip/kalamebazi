import { WORD_BANKS as EN_WORD_BANKS } from '../src/words.js';
import { scoreGuess, validateHardMode, ATTEMPT_LIMIT } from '../src/game.js';
import { updateGameSession } from './db.js';

/** @type {Record<string, object>} */
const cache = {};

/**
 * Loads word banks for the given language. Results are cached after the first load.
 * @param {'en'|'fa'} language
 * @returns {Promise<Record<string, { solutions: string[], guesses: string[] }>>}
 */
export async function loadWordBanks(language) {
  if (cache[language]) {
    return cache[language];
  }

  if (language === 'en') {
    cache['en'] = EN_WORD_BANKS;
    return cache['en'];
  }

  if (language === 'fa') {
    const { WORD_BANKS } = await import('../src/words-fa.js');
    cache['fa'] = WORD_BANKS;
    return cache['fa'];
  }

  throw new Error(`Unsupported language: ${language}`);
}

/**
 * Picks a random word from the solutions in the '5'-letter bank.
 * @param {Record<string, { solutions: string[], guesses: string[] }>} wordBanks
 * @returns {string}
 */
export function pickRandomWord(wordBanks) {
  const solutions = wordBanks['5'].solutions;
  return solutions[Math.floor(Math.random() * solutions.length)];
}

/**
 * Builds a Set containing all valid guesses (solutions + guesses).
 * @param {Record<string, { solutions: string[], guesses: string[] }>} wordBanks
 * @returns {Set<string>}
 */
export function buildValidGuessesSet(wordBanks) {
  return new Set([...wordBanks['5'].solutions, ...wordBanks['5'].guesses]);
}


/**
 * Processes one guess for a game session.
 * @param {import('better-sqlite3').Database} db
 * @param {number} sessionId
 * @param {string} guessWord
 * @param {string} secretWord
 * @param {Set<string>} validGuesses
 * @param {boolean} hardMode
 * @returns {{ status: string, guesses: Array, guessWord: string, result: string[] } | { error: string }}
 */
export function processGuess(db, sessionId, guessWord, secretWord, validGuesses, hardMode) {
  const session = db.prepare('SELECT * FROM game_sessions WHERE id = ?').get(sessionId);
  if (!session) throw new Error(`Session not found: ${sessionId}`);

  if (session.status !== 'playing') {
    return { error: 'game_already_over' };
  }

  guessWord = guessWord.toLowerCase();

  const guesses = JSON.parse(session.guesses);

  if (!validGuesses.has(guessWord)) {
    return { error: 'not_in_word_list' };
  }

  if (hardMode) {
    const hardError = validateHardMode({ guesses }, guessWord);
    if (hardError) {
      return { error: hardError.code, detail: hardError };
    }
  }

  const result = scoreGuess(secretWord, guessWord);
  guesses.push({ word: guessWord, result });

  const won = result.every(r => r === 'correct');
  const lost = !won && guesses.length >= ATTEMPT_LIMIT;
  const status = won ? 'won' : lost ? 'lost' : 'playing';

  updateGameSession(db, sessionId, {
    status,
    guesses,
    finishedAt: (won || lost) ? Date.now() : undefined,
  });

  return { status, guesses, guessWord, result };
}
