# Fix Review Issues Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fix all issues found in the initial code review: CSS font-weight values, saveJson error handling, misleading toast message, deprecated clipboard API fallback, missing null safety, missing timer cleanup, WORD_BANKS guard, and incomplete test coverage.

**Architecture:** All fixes are isolated edits to `styles.css`, `src/app.js`, and `tests/game.test.js`. No new files needed. Changes are independent and low-risk.

**Tech Stack:** Vanilla JS (ES modules), Node built-in test runner (`node:test`), plain CSS.

---

### Task 1: Fix invalid CSS font-weight values

**Files:**
- Modify: `styles.css`

- [ ] **Step 1: Fix the five non-standard font-weight values**

In `styles.css`, replace all non-standard values:
- Line 158 `.status-strip h2`: `font-weight: 720` → `font-weight: 700`
- Line 230 `.toast`: `font-weight: 720` → `font-weight: 700`
- Line 332 `.key`: `font-weight: 780` → `font-weight: 800`
- Line 360 `.primary-button, .secondary-button`: `font-weight: 720` → `font-weight: 700`
- Line 502 `.bar`: `font-weight: 750` → `font-weight: 700`

- [ ] **Step 2: Verify no non-standard values remain**

Run: `grep -n "font-weight:" styles.css`
Expected: only values 700 and 800.

---

### Task 2: Fix saveJson() error handling and hard mode toast message

**Files:**
- Modify: `src/app.js:309,609`

- [ ] **Step 1: Add try-catch to saveJson()**

Replace the current `saveJson` function at line 609:

```js
function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast("Failed to save progress");
  }
}
```

- [ ] **Step 2: Fix hard mode toast message**

At line 309, replace:
```js
showToast("Hard mode can change before a game starts");
```
with:
```js
showToast("Hard mode can only change before a game starts");
```

---

### Task 3: Replace deprecated execCommand clipboard fallback

**Files:**
- Modify: `src/app.js:491`

- [ ] **Step 1: Replace fallbackCopy with a selection-based approach**

`document.execCommand("copy")` is deprecated. Replace `fallbackCopy` with a version that uses the Selection API (still widely supported as a fallback path):

```js
function fallbackCopy(text) {
  const textarea = document.createElement("textarea");
  textarea.value = text;
  textarea.setAttribute("readonly", "");
  textarea.className = "copy-buffer";
  document.body.append(textarea);
  textarea.select();
  try {
    document.execCommand("copy");
  } catch {
    // execCommand unavailable; user sees "Result selected" toast and can copy manually
  }
  textarea.remove();
}
```

Note: There is no non-deprecated universal fallback for clipboard writes without the Clipboard API. The try-catch prevents a silent throw if `execCommand` is fully removed, and the "Result selected" toast already signals the user to copy manually.

---

### Task 4: Minor defensive fixes in src/app.js

**Files:**
- Modify: `src/app.js:36,92,512`

- [ ] **Step 1: Guard WORD_BANKS access**

At line 36, wrap the validGuesses initialization:

```js
if (!WORD_BANKS[5]?.guesses || !WORD_BANKS[5]?.solutions) {
  throw new Error("Word bank for length 5 failed to load");
}
const validGuesses = new Set([...WORD_BANKS[5].guesses, ...WORD_BANKS[5].solutions]);
```

- [ ] **Step 2: Add null safety to modal close buttons**

At line 93, add optional chaining:

```js
button.addEventListener("click", () => button.closest("dialog")?.close());
```

- [ ] **Step 3: Clear interval on page unload**

After the `startTimer` function (line 515), add a beforeunload listener inside `initialize()`:

```js
window.addEventListener("beforeunload", () => window.clearInterval(timerId));
```

---

### Task 5: Add missing test coverage

**Files:**
- Modify: `tests/game.test.js`

- [ ] **Step 1: Add tests for uncovered game.js paths**

Append these tests to `tests/game.test.js`:

```js
test("scoreGuess returns all absent when no letters match", () => {
  assert.deepEqual(scoreGuess("zxqjw", "crane"), [
    "absent", "absent", "absent", "absent", "absent",
  ]);
});

test("applyGuess advances status to lost after six wrong guesses", () => {
  let state = createInitialGame({ solution: "crane", mode: "daily", hardMode: false });
  const guesses = ["slate", "proud", "flint", "beach", "moldy", "sugar"];
  const valid = new Set(guesses);
  for (const g of guesses) {
    const outcome = applyGuess(state, g, { validGuesses: valid });
    state = outcome.state;
  }
  assert.equal(state.status, "lost");
  assert.equal(state.guesses.length, ATTEMPT_LIMIT);
});

test("applyGuess rejects guess not in validGuesses", () => {
  const state = createInitialGame({ solution: "crane", mode: "daily", hardMode: false });
  const outcome = applyGuess(state, "zzzzz", { validGuesses: new Set(["crane"]) });
  assert.equal(outcome.error, "Not in word list");
  assert.equal(outcome.state.guesses.length, 0);
});

test("validateHardMode returns null when all constraints satisfied", () => {
  let state = createInitialGame({ solution: "crane", mode: "daily", hardMode: true });
  state = applyGuess(state, "cared", {
    validGuesses: new Set(["cared", "crane"]),
  }).state;
  assert.equal(validateHardMode(state, "crane"), null);
});

test("getDailySolution returns different words on different dates", () => {
  const day1 = getDailySolution(new Date("2026-01-01T12:00:00.000Z"));
  const day2 = getDailySolution(new Date("2026-06-15T12:00:00.000Z"));
  assert.notEqual(day1.dateKey, day2.dateKey);
});
```

- [ ] **Step 2: Run tests to verify all pass**

Run: `node --test tests/*.test.js`
Expected: all tests pass with no failures.