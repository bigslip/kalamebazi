import assert from "node:assert/strict";
import test from "node:test";

import { applyGuess, createInitialGame, getDailySolution, scoreGuess } from "../src/game.js";
import { LANGUAGES } from "../src/languages.js";
import { WORD_BANKS } from "../src/words-fa.js";

const fa = LANGUAGES.fa;
const normalize = fa.normalizeInput;

// --- Normalization ---

test("normalizePersian strips harakat", () => {
  assert.equal(normalize("کِتاب"), "کتاب");
  assert.equal(normalize("مُحَمَّد"), "محمد");
});

test("normalizePersian strips ZWNJ", () => {
  assert.equal(normalize("زنده‌گی"), "زندهگی");
});

test("normalizePersian maps Arabic kaf and ya to Persian", () => {
  assert.equal(normalize("ك"), "ک");
  assert.equal(normalize("ي"), "ی");
});

test("normalizePersian maps Arabic ta marbuta to Persian ha", () => {
  assert.equal(normalize("ة"), "ه");
});

test("normalizePersian maps Arabic alef+hamza but NOT alef madda (آ)", () => {
  assert.equal(normalize("أ"), "ا");
  assert.equal(normalize("إ"), "ا");
  assert.equal(normalize("آ"), "آ"); // آ is a distinct Persian letter
});

test("normalizePersian is idempotent", () => {
  const word = "زندگی";
  assert.equal(normalize(normalize(word)), normalize(word));
});

// --- validateChar ---

test("validateChar accepts Persian letters including آ and ژ", () => {
  assert.ok(fa.validateChar("ض"));
  assert.ok(fa.validateChar("آ"));
  assert.ok(fa.validateChar("ژ"));
  assert.ok(fa.validateChar("ی"));
});

test("validateChar rejects Latin letters and Arabic-Indic digits", () => {
  assert.ok(!fa.validateChar("a"));
  assert.ok(!fa.validateChar("Z"));
  assert.ok(!fa.validateChar("۵")); // Arabic-Indic digit
  assert.ok(!fa.validateChar("?")); // Arabic question mark
});

// --- scoreGuess with Persian words ---

test("scoreGuess correctly scores a 5-letter Persian word", () => {
  const result = scoreGuess("باران", "باران");
  assert.deepEqual(result, ["correct", "correct", "correct", "correct", "correct"]);
});

test("scoreGuess marks present and absent for Persian", () => {
  // secret: ب-ا-ر-ا-ن  guess: ا-ن-ب-ا-ر
  // position 3 (ا) is exact match; others rearranged → all present
  const result = scoreGuess("باران", "انبار");
  assert.deepEqual(result, ["present", "present", "present", "correct", "present"]);
});

// --- applyGuess with Persian word bank ---

test("applyGuess accepts a valid Persian guess", () => {
  const solution = WORD_BANKS["5"].solutions[0];
  const state = createInitialGame({ solution, mode: "daily", hardMode: false });
  const validGuesses = new Set([...WORD_BANKS["5"].guesses, ...WORD_BANKS["5"].solutions]);
  const { error, state: next } = applyGuess(state, solution, { validGuesses });
  assert.equal(error, null);
  assert.equal(next.status, "won");
});

test("applyGuess rejects a Persian guess not in the word list", () => {
  const solution = WORD_BANKS["5"].solutions[0];
  const state = createInitialGame({ solution, mode: "daily", hardMode: false });
  const { error } = applyGuess(state, "ممممم", { validGuesses: new Set([solution]) });
  assert.equal(error?.code, "ERR_NOT_IN_LIST");
});

// --- getDailySolution with Persian word bank ---

test("getDailySolution returns a 5-char Persian word from the FA bank", () => {
  const result = getDailySolution(new Date(), 5, WORD_BANKS, fa.epoch);
  assert.ok(WORD_BANKS["5"].solutions.includes(result.word), `${result.word} not in FA solutions`);
  assert.equal([...result.word].length, 5);
});

// --- Word bank integrity ---

test("Persian word bank has at least 500 solutions and 1000 guesses", () => {
  assert.ok(WORD_BANKS["5"].solutions.length >= 500);
  assert.ok(WORD_BANKS["5"].guesses.length >= 1000);
});

test("all Persian solutions are exactly 5 characters", () => {
  const bad = WORD_BANKS["5"].solutions.filter((w) => [...w].length !== 5);
  assert.equal(bad.length, 0, `Bad words: ${bad.join(", ")}`);
});

test("all Persian solutions are in the guesses set (solutions are a subset of guesses)", () => {
  const guessSet = new Set(WORD_BANKS["5"].guesses);
  const notInGuesses = WORD_BANKS["5"].solutions.filter((w) => !guessSet.has(w));
  assert.equal(notInGuesses.length, 0, `Solutions not in guesses: ${notInGuesses.slice(0, 5).join(", ")}`);
});

// --- charToDisplay ---

test("fa.charToDisplay returns character as-is (no uppercase)", () => {
  assert.equal(fa.charToDisplay("ک"), "ک");
  assert.equal(fa.charToDisplay("آ"), "آ");
});
