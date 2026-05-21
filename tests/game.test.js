import assert from "node:assert/strict";
import test from "node:test";

import {
  ATTEMPT_LIMIT,
  applyGuess,
  createInitialGame,
  createShareText,
  getDailySolution,
  getDateKey,
  getNextKeyboardStatus,
  scoreGuess,
  validateHardMode,
} from "../src/game.js";
import { WORD_BANKS } from "../src/words.js";

test("scores exact letters as correct", () => {
  assert.deepEqual(scoreGuess("crane", "crane"), [
    "correct",
    "correct",
    "correct",
    "correct",
    "correct",
  ]);
});

test("scores present letters only after exact matches are reserved", () => {
  assert.deepEqual(scoreGuess("abbey", "babes"), [
    "present",
    "present",
    "correct",
    "correct",
    "absent",
  ]);
});

test("does not over-award duplicate present letters", () => {
  assert.deepEqual(scoreGuess("civic", "vivid"), [
    "absent",
    "correct",
    "correct",
    "correct",
    "absent",
  ]);
});

test("rejects invalid guesses without consuming an attempt", () => {
  const state = createInitialGame({
    solution: "crane",
    mode: "daily",
    hardMode: false,
  });

  const result = applyGuess(state, "zzzzz", {
    validGuesses: new Set(["crane", "slate"]),
  });

  assert.equal(result.error?.code, "ERR_NOT_IN_LIST");
  assert.equal(result.state.guesses.length, 0);
  assert.equal(result.state.status, "playing");
});

test("wins when the guess matches the solution", () => {
  const state = createInitialGame({
    solution: "crane",
    mode: "daily",
    hardMode: false,
  });

  const result = applyGuess(state, "crane", {
    validGuesses: new Set(["crane"]),
  });

  assert.equal(result.error, null);
  assert.equal(result.state.status, "won");
  assert.equal(result.state.guesses.length, 1);
});

test("loses after six failed guesses", () => {
  let state = createInitialGame({
    solution: "crane",
    mode: "daily",
    hardMode: false,
  });
  const validGuesses = new Set(["slate", "proud", "flint", "beach", "moldy", "sugar"]);

  for (const guess of validGuesses) {
    state = applyGuess(state, guess, { validGuesses }).state;
  }

  assert.equal(state.guesses.length, ATTEMPT_LIMIT);
  assert.equal(state.status, "lost");
});

test("daily solution is stable for the same UTC date", () => {
  const morning = getDailySolution(new Date("2026-05-19T00:30:00.000Z"));
  const evening = getDailySolution(new Date("2026-05-19T23:30:00.000Z"));

  assert.equal(morning.word, evening.word);
  assert.equal(morning.dateKey, "2026-05-19");
  assert.equal(evening.dateKey, "2026-05-19");
  assert.equal(getDateKey(new Date("2026-05-19T23:30:00.000Z")), "2026-05-19");
});

test("keyboard status keeps the strongest known status", () => {
  assert.equal(getNextKeyboardStatus(undefined, "absent"), "absent");
  assert.equal(getNextKeyboardStatus("absent", "present"), "present");
  assert.equal(getNextKeyboardStatus("present", "correct"), "correct");
  assert.equal(getNextKeyboardStatus("correct", "absent"), "correct");
});

test("hard mode requires revealed greens and yellows", () => {
  let state = createInitialGame({
    solution: "crane",
    mode: "daily",
    hardMode: true,
  });
  state = applyGuess(state, "cared", {
    validGuesses: new Set(["cared", "spore", "crept"]),
  }).state;

  assert.deepEqual(validateHardMode(state, "spore"), { code: "ERR_MISSING_CORRECT", position: 0, letter: "c" });
  assert.deepEqual(validateHardMode(state, "crept"), { code: "ERR_MISSING_LETTER", letter: "a" });
});

test("share text hides letters and includes puzzle metadata", () => {
  let state = createInitialGame({
    solution: "crane",
    mode: "daily",
    hardMode: true,
    puzzleNumber: 42,
    dateKey: "2026-05-19",
  });
  state = applyGuess(state, "slate", {
    validGuesses: new Set(["slate", "crane"]),
  }).state;
  state = applyGuess(state, "crane", {
    validGuesses: new Set(["slate", "crane"]),
  }).state;

  const share = createShareText(state);

  assert.match(share, /^Wordly 42 2\/6\*/);
  assert.match(share, /🟩/);
  assert.doesNotMatch(share, /crane|slate/i);
});

test("word banks satisfy the requested minimum sizes for five-letter play", () => {
  assert.ok(WORD_BANKS[5].solutions.length >= 2000);
  assert.ok(WORD_BANKS[5].guesses.length >= 10000);
});

test("scoreGuess returns all absent when no letters match", () => {
  assert.deepEqual(scoreGuess("zxqjw", "crane"), [
    "absent", "absent", "absent", "absent", "absent",
  ]);
});

test("applyGuess rejects guess not in validGuesses without consuming attempt", () => {
  const state = createInitialGame({ solution: "crane", mode: "daily", hardMode: false });
  const outcome = applyGuess(state, "zzzzz", { validGuesses: new Set(["crane"]) });
  assert.equal(outcome.error?.code, "ERR_NOT_IN_LIST");
  assert.equal(outcome.state.guesses.length, 0);
});

test("validateHardMode returns null when all constraints are satisfied", () => {
  let state = createInitialGame({ solution: "crane", mode: "daily", hardMode: true });
  state = applyGuess(state, "cared", {
    validGuesses: new Set(["cared", "crane"]),
  }).state;
  assert.equal(validateHardMode(state, "crane"), null);
});

test("getDailySolution returns different dateKeys for different dates", () => {
  const day1 = getDailySolution(new Date("2026-01-01T12:00:00.000Z"));
  const day2 = getDailySolution(new Date("2026-06-15T12:00:00.000Z"));
  assert.notEqual(day1.dateKey, day2.dateKey);
});

test("applyGuess ends game as lost after six wrong guesses", () => {
  let state = createInitialGame({ solution: "crane", mode: "daily", hardMode: false });
  const guesses = ["slate", "proud", "flint", "beach", "moldy", "sugar"];
  const valid = new Set(guesses);
  for (const g of guesses) {
    state = applyGuess(state, g, { validGuesses: valid }).state;
  }
  assert.equal(state.status, "lost");
  assert.equal(state.guesses.length, ATTEMPT_LIMIT);
});
