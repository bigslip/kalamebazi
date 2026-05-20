# Wordly

A static, vanilla HTML/CSS/JavaScript word guessing game inspired by Wordle.

## Features

- Five-letter daily puzzle with six attempts
- Shared daily answer selected by UTC date
- Practice mode with random words
- Valid guess checking with a 10,000+ word local list
- 2,500 local solution words
- Dark Modern Panel UI with light mode toggle
- Physical and on-screen keyboard support
- Tile reveal animations, invalid-row shake, and win confetti
- Hard mode, timer, persisted game state, statistics, and share text
- Responsive layout and ARIA live feedback

## Run locally

```bash
npm start
```

Then open:

```text
http://localhost:4173
```

The app has no build step. The local server is used because browser ES modules are more reliable over HTTP than from `file://`.

## Test

```bash
npm test
```

The tests cover the pure game rules, duplicate-letter scoring, daily puzzle stability, hard mode validation, share output, and word-list size requirements.
