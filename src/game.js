import { WORD_BANKS } from "./words.js";

export const WORD_LENGTH = 5;
export const ATTEMPT_LIMIT = 6;
export const GAME_EPOCH = Date.UTC(2021, 5, 19);

const STATUS_STRENGTH = {
  absent: 1,
  present: 2,
  correct: 3,
};

export function normalizeWord(word) {
  return String(word || "").trim().toLowerCase();
}

export function getDateKey(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function getPuzzleNumber(date = new Date()) {
  const today = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate());
  return Math.floor((today - GAME_EPOCH) / 86_400_000) + 1;
}

export function getDailySolution(date = new Date(), wordLength = WORD_LENGTH, wordBanks = WORD_BANKS) {
  const bank = wordBanks[wordLength];
  if (!bank?.solutions?.length) {
    throw new Error(`No solution bank for ${wordLength}-letter words`);
  }

  const puzzleNumber = getPuzzleNumber(date);
  const index = modulo(puzzleNumber - 1, bank.solutions.length);

  return {
    word: bank.solutions[index],
    puzzleNumber,
    dateKey: getDateKey(date),
  };
}

export function createInitialGame({
  solution,
  mode = "daily",
  hardMode = false,
  puzzleNumber = null,
  dateKey = null,
  startedAt = Date.now(),
} = {}) {
  const normalizedSolution = normalizeWord(solution);
  if (normalizedSolution.length !== WORD_LENGTH) {
    throw new Error("A five-letter solution is required");
  }

  return {
    solution: normalizedSolution,
    mode,
    hardMode: Boolean(hardMode),
    puzzleNumber,
    dateKey,
    guesses: [],
    status: "playing",
    startedAt,
    endedAt: null,
  };
}

export function scoreGuess(secret, guess) {
  const secretLetters = normalizeWord(secret).split("");
  const guessLetters = normalizeWord(guess).split("");
  const result = Array(guessLetters.length).fill("absent");
  const remaining = new Map();

  for (let index = 0; index < guessLetters.length; index += 1) {
    if (guessLetters[index] === secretLetters[index]) {
      result[index] = "correct";
      continue;
    }

    remaining.set(secretLetters[index], (remaining.get(secretLetters[index]) || 0) + 1);
  }

  for (let index = 0; index < guessLetters.length; index += 1) {
    if (result[index] === "correct") {
      continue;
    }

    const letter = guessLetters[index];
    const count = remaining.get(letter) || 0;
    if (count > 0) {
      result[index] = "present";
      remaining.set(letter, count - 1);
    }
  }

  return result;
}

export function applyGuess(state, rawGuess, { validGuesses = new Set(), now = Date.now() } = {}) {
  if (!state || state.status !== "playing") {
    return { state, result: null, error: "Game is already over" };
  }

  const guess = normalizeWord(rawGuess);
  if (guess.length !== WORD_LENGTH) {
    return { state, result: null, error: "Not enough letters" };
  }

  if (!validGuesses.has(guess)) {
    return { state, result: null, error: "Not in word list" };
  }

  const hardModeError = state.hardMode ? validateHardMode(state, guess) : null;
  if (hardModeError) {
    return { state, result: null, error: hardModeError };
  }

  const result = scoreGuess(state.solution, guess);
  const guesses = [...state.guesses, { word: guess, result }];
  const won = guess === state.solution;
  const lost = !won && guesses.length >= ATTEMPT_LIMIT;

  return {
    state: {
      ...state,
      guesses,
      status: won ? "won" : lost ? "lost" : "playing",
      endedAt: won || lost ? now : state.endedAt,
    },
    result,
    error: null,
  };
}

export function validateHardMode(state, rawGuess) {
  const guess = normalizeWord(rawGuess);
  const requiredByPosition = Array(WORD_LENGTH).fill(null);
  const requiredCounts = new Map();

  for (const previousGuess of state.guesses) {
    for (let index = 0; index < previousGuess.word.length; index += 1) {
      const letter = previousGuess.word[index];
      const status = previousGuess.result[index];

      if (status === "correct") {
        requiredByPosition[index] = letter;
      }

      if (status === "correct" || status === "present") {
        requiredCounts.set(letter, Math.max(requiredCounts.get(letter) || 0, countRevealedLetters(previousGuess, letter)));
      }
    }
  }

  for (let index = 0; index < requiredByPosition.length; index += 1) {
    const required = requiredByPosition[index];
    if (required && guess[index] !== required) {
      return `${ordinal(index + 1)} letter must be ${required.toUpperCase()}`;
    }
  }

  for (const [letter, count] of requiredCounts) {
    if (countLetters(guess, letter) < count) {
      return `Guess must contain ${letter.toUpperCase()}`;
    }
  }

  return null;
}

export function getNextKeyboardStatus(current, next) {
  if (!current) {
    return next;
  }

  return STATUS_STRENGTH[next] > STATUS_STRENGTH[current] ? next : current;
}

export function getKeyboardStatuses(guesses) {
  return guesses.reduce((statuses, guess) => {
    guess.word.split("").forEach((letter, index) => {
      statuses[letter] = getNextKeyboardStatus(statuses[letter], guess.result[index]);
    });
    return statuses;
  }, {});
}

export function createShareText(state) {
  const attemptText = state.status === "won" ? `${state.guesses.length}/${ATTEMPT_LIMIT}` : `X/${ATTEMPT_LIMIT}`;
  const hardModeText = state.hardMode ? "*" : "";
  const titleParts = ["Wordly"];

  if (state.puzzleNumber) {
    titleParts.push(String(state.puzzleNumber));
  }

  titleParts.push(`${attemptText}${hardModeText}`);

  if (state.mode === "practice") {
    titleParts.push("Practice");
  }

  const rows = state.guesses.map((guess) => guess.result.map(statusToSquare).join(""));
  return `${titleParts.join(" ")}\n${rows.join("\n")}`;
}

export function isValidGuess(word, validGuesses) {
  return validGuesses.has(normalizeWord(word));
}

function statusToSquare(status) {
  if (status === "correct") {
    return "🟩";
  }

  if (status === "present") {
    return "🟨";
  }

  return "⬛";
}

function countRevealedLetters(guess, letter) {
  return guess.word.split("").filter((candidate, index) => {
    return candidate === letter && (guess.result[index] === "correct" || guess.result[index] === "present");
  }).length;
}

function countLetters(word, letter) {
  return word.split("").filter((candidate) => candidate === letter).length;
}

function ordinal(number) {
  const names = ["1st", "2nd", "3rd", "4th", "5th"];
  return names[number - 1] || `${number}th`;
}

function modulo(value, length) {
  return ((value % length) + length) % length;
}
