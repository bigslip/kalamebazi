import {
  ATTEMPT_LIMIT,
  WORD_LENGTH,
  applyGuess,
  createInitialGame,
  createShareText,
  getDailySolution,
  getKeyboardStatuses,
} from "./game.js";
import { WORD_BANKS as EN_WORD_BANKS } from "./words.js";
import { LANGUAGES } from "./languages.js";

const LANG_KEY = "wordly:lang";

const STORAGE_KEYS = {
  settings: "wordly:settings",
  stats: (code) => `wordly:${code}:stats`,
  practice: (code) => `wordly:${code}:practice`,
  daily: (code, dateKey) => `wordly:${code}:daily:${dateKey}`,
};

const DEFAULT_SETTINGS = {
  theme: "dark",
  hardMode: false,
  mode: "daily",
};

const DEFAULT_STATS = {
  played: 0,
  wins: 0,
  currentStreak: 0,
  maxStreak: 0,
  distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
  totalSeconds: 0,
  lastCompletedDate: null,
};

let langCode = loadJson(LANG_KEY, { code: "en" }).code;
let lang = LANGUAGES[langCode] || LANGUAGES.en;
let wordBanks = null;
let validGuesses = null;

let settings = loadJson(STORAGE_KEYS.settings, DEFAULT_SETTINGS);
let stats = loadJson(STORAGE_KEYS.stats(langCode), DEFAULT_STATS);
let game = null;
let currentInput = "";
let toastTimer = null;
let timerId = null;
let revealRow = null;
let shakeRow = null;

const elements = {
  board: document.querySelector("#board"),
  keyboard: document.querySelector("#keyboard"),
  toast: document.querySelector("#toast"),
  liveStatus: document.querySelector("#liveStatus"),
  puzzleLabel: document.querySelector("#puzzleLabel"),
  gameTitle: document.querySelector("#gameTitle"),
  modeLabel: document.querySelector("#modeLabel"),
  timerValue: document.querySelector("#timerValue"),
  dailyModeButton: document.querySelector("#dailyModeButton"),
  practiceModeButton: document.querySelector("#practiceModeButton"),
  hardModeToggle: document.querySelector("#hardModeToggle"),
  themeButton: document.querySelector("#themeButton"),
  statsButton: document.querySelector("#statsButton"),
  howToButton: document.querySelector("#howToButton"),
  langButton: document.querySelector("#langButton"),
  statsModal: document.querySelector("#statsModal"),
  howToModal: document.querySelector("#howToModal"),
  howToTitle: document.querySelector("#howToTitle"),
  statsTitle: document.querySelector("#statsTitle"),
  howToBody: document.querySelector("#howToBody"),
  statsGrid: document.querySelector("#statsGrid"),
  distribution: document.querySelector("#distribution"),
  distributionTitle: document.querySelector("#distributionTitle"),
  postGameActions: document.querySelector("#postGameActions"),
  shareButton: document.querySelector("#shareButton"),
  newPracticeButton: document.querySelector("#newPracticeButton"),
  confettiCanvas: document.querySelector("#confettiCanvas"),
  hardModeSpan: document.querySelector("#hardModeSpan"),
  closeHowTo: document.querySelector("#howToModal [data-close-modal]"),
  closeStats: document.querySelector("#statsModal [data-close-modal]"),
  brandTitle: document.querySelector("#brandTitle"),
};

initialize();

async function initialize() {
  document.documentElement.dataset.theme = settings.theme;
  document.documentElement.lang = lang.htmlLang;
  document.documentElement.dir = lang.dir;

  wordBanks = await loadWordBanks(lang);
  validGuesses = buildValidGuesses(wordBanks);
  game = loadGameForMode(settings.mode);

  elements.hardModeToggle.checked = settings.hardMode;
  renderUI();
  render();
  startTimer();

  document.addEventListener("keydown", handlePhysicalKeyboard);
  elements.keyboard.addEventListener("click", handleKeyboardClick);
  elements.dailyModeButton.addEventListener("click", () => switchMode("daily"));
  elements.practiceModeButton.addEventListener("click", () => switchMode("practice"));
  elements.hardModeToggle.addEventListener("change", handleHardModeChange);
  elements.themeButton.addEventListener("click", toggleTheme);
  elements.statsButton.addEventListener("click", openStats);
  elements.howToButton.addEventListener("click", () => elements.howToModal.showModal());
  elements.shareButton.addEventListener("click", shareResult);
  elements.newPracticeButton.addEventListener("click", startPracticeGame);
  elements.langButton.addEventListener("click", handleLangSwitch);

  document.querySelectorAll("[data-close-modal]").forEach((button) => {
    button.addEventListener("click", () => button.closest("dialog")?.close());
  });

  window.addEventListener("beforeunload", () => window.clearInterval(timerId));
}

async function loadWordBanks(langConfig) {
  if (!langConfig.wordBankModule) {
    return EN_WORD_BANKS;
  }
  const module = await import(langConfig.wordBankModule);
  return module.WORD_BANKS;
}

function buildValidGuesses(banks) {
  if (!banks[5]?.guesses || !banks[5]?.solutions) {
    throw new Error("Word bank for length 5 failed to load");
  }
  return new Set([...banks[5].guesses, ...banks[5].solutions]);
}

async function handleLangSwitch() {
  const codes = Object.keys(LANGUAGES);
  const nextIndex = (codes.indexOf(langCode) + 1) % codes.length;
  await switchLanguage(codes[nextIndex]);
}

async function switchLanguage(code) {
  elements.langButton.disabled = true;
  langCode = code;
  lang = LANGUAGES[code] || LANGUAGES.en;
  saveJson(LANG_KEY, { code });

  document.documentElement.lang = lang.htmlLang;
  document.documentElement.dir = lang.dir;

  wordBanks = await loadWordBanks(lang);
  validGuesses = buildValidGuesses(wordBanks);

  stats = loadJson(STORAGE_KEYS.stats(code), DEFAULT_STATS);
  game = loadGameForMode(settings.mode);
  currentInput = "";

  loadPersianFont(code);
  renderUI();
  render();
  elements.langButton.disabled = false;
}

function loadPersianFont(code) {
  if (code !== "fa" || document.querySelector("#persian-font")) return;
  const link = document.createElement("link");
  link.id = "persian-font";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;700;800&display=swap";
  document.head.appendChild(link);
}

function renderUI() {
  const ui = lang.ui;
  if (elements.brandTitle) elements.brandTitle.textContent = ui.title;
  if (elements.howToTitle) elements.howToTitle.textContent = ui.howToTitle;
  if (elements.statsTitle) elements.statsTitle.textContent = ui.statsTitle;
  if (elements.howToBody) elements.howToBody.innerHTML = ui.howToBody;
  if (elements.distributionTitle) elements.distributionTitle.textContent = ui.guessDistribution;
  if (elements.shareButton) elements.shareButton.textContent = ui.shareButton;
  if (elements.newPracticeButton) elements.newPracticeButton.textContent = ui.newPracticeButton;
  if (elements.hardModeSpan) elements.hardModeSpan.textContent = ui.hardModeLabel;
  if (elements.howToButton) elements.howToButton.setAttribute("aria-label", ui.ariaHowToButton);
  if (elements.statsButton) elements.statsButton.setAttribute("aria-label", ui.ariaStatsButton);
  if (elements.langButton) {
    elements.langButton.setAttribute("aria-label", ui.ariaLangButton);
    const span = elements.langButton.querySelector("span");
    if (span) span.textContent = ui.langButtonLabel;
  }
  if (elements.themeButton) {
    const isDark = settings.theme === "dark";
    elements.themeButton.setAttribute("aria-label", isDark ? ui.ariaToggleLightMode : ui.ariaToggleDarkMode);
  }
  if (elements.board) elements.board.setAttribute("aria-label", ui.ariaBoard);
  if (elements.keyboard) elements.keyboard.setAttribute("aria-label", ui.ariaKeyboard);
  if (elements.dailyModeButton) elements.dailyModeButton.textContent = ui.modeDaily;
  if (elements.practiceModeButton) elements.practiceModeButton.textContent = ui.modePractice;
  if (elements.closeHowTo) elements.closeHowTo.setAttribute("aria-label", ui.closeHowTo);
  if (elements.closeStats) elements.closeStats.setAttribute("aria-label", ui.closeStats);
}

function loadGameForMode(mode) {
  if (mode === "practice") {
    const saved = loadJson(STORAGE_KEYS.practice(langCode), null);
    if (saved?.solution && saved.status === "playing") {
      return saved;
    }
    return createPracticeGame();
  }

  const daily = getDailySolution(new Date(), WORD_LENGTH, wordBanks, lang.epoch);
  const storageKey = STORAGE_KEYS.daily(langCode, daily.dateKey);
  const saved = loadJson(storageKey, null);

  if (saved?.solution && saved.dateKey === daily.dateKey) {
    return saved;
  }

  return {
    ...createInitialGame({
      solution: daily.word,
      mode: "daily",
      hardMode: settings.hardMode,
      puzzleNumber: daily.puzzleNumber,
      dateKey: daily.dateKey,
    }),
    recorded: false,
  };
}

function createPracticeGame() {
  const solutions = wordBanks[5].solutions;
  const solution = solutions[Math.floor(Math.random() * solutions.length)];
  return {
    ...createInitialGame({
      solution,
      mode: "practice",
      hardMode: settings.hardMode,
    }),
    recorded: false,
  };
}

function handlePhysicalKeyboard(event) {
  if (event.metaKey || event.ctrlKey || event.altKey || event.target.closest("dialog")) {
    return;
  }

  if (event.key === "Enter") {
    event.preventDefault();
    submitGuess();
    return;
  }

  if (event.key === "Backspace") {
    event.preventDefault();
    removeLetter();
    return;
  }

  if (lang.validateChar(event.key)) {
    event.preventDefault();
    addLetter(event.key);
  }
}

function handleKeyboardClick(event) {
  const button = event.target.closest("button[data-key]");
  if (!button) return;

  const key = button.dataset.key;
  if (key === "Enter") {
    submitGuess();
  } else if (key === "Backspace") {
    removeLetter();
  } else {
    addLetter(key);
  }
}

function addLetter(letter) {
  if (game.status !== "playing" || [...currentInput].length >= WORD_LENGTH) {
    return;
  }
  currentInput += lang.normalizeInput(letter);
  renderBoard();
}

function removeLetter() {
  if (game.status !== "playing") return;
  const chars = [...currentInput];
  chars.pop();
  currentInput = chars.join("");
  renderBoard();
}

function submitGuess() {
  if (game.status !== "playing") return;

  if ([...currentInput].length < WORD_LENGTH) {
    rejectGuess(lang.ui.notEnoughLetters);
    return;
  }

  const guess = lang.normalizeInput(currentInput);
  const outcome = applyGuess(game, guess, { validGuesses });

  if (outcome.error) {
    rejectGuess(getErrorMessage(outcome.error));
    return;
  }

  game = outcome.state;
  revealRow = game.guesses.length - 1;
  currentInput = "";
  saveCurrentGame();
  render();

  const finalStatus = game.status;
  if (finalStatus !== "playing") {
    window.setTimeout(() => finishGame(finalStatus), 1500);
  }

  window.setTimeout(() => {
    revealRow = null;
    renderBoard();
  }, 1800);
}

function getErrorMessage(error) {
  const ui = lang.ui;
  switch (error.code) {
    case "ERR_TOO_SHORT": return ui.notEnoughLetters;
    case "ERR_NOT_IN_LIST": return ui.notInWordList;
    case "ERR_MISSING_CORRECT":
      return ui.hardModeCorrect(lang.ordinals[error.position] || String(error.position + 1), error.letter);
    case "ERR_MISSING_LETTER":
      return ui.hardModeMustContain(error.letter);
    default: return ui.notInWordList;
  }
}

function rejectGuess(message) {
  shakeRow = game.guesses.length;
  showToast(message);
  renderBoard();

  window.setTimeout(() => {
    shakeRow = null;
    renderBoard();
  }, 500);
}

function finishGame(status) {
  const display = [...game.solution].map(lang.charToDisplay).join("");
  if (status === "won") {
    showToast(lang.ui.correct(display));
    launchConfetti();
  } else {
    showToast(lang.ui.theWordWas(display));
  }

  recordDailyStats();
  saveCurrentGame();
  render();
}

function recordDailyStats() {
  if (game.mode !== "daily" || game.recorded || game.status === "playing") {
    return;
  }

  const elapsedSeconds = Math.max(0, Math.round(((game.endedAt || Date.now()) - game.startedAt) / 1000));
  const won = game.status === "won";
  const previousCompletedDate = stats.lastCompletedDate;

  stats = {
    ...stats,
    played: stats.played + 1,
    wins: stats.wins + (won ? 1 : 0),
    totalSeconds: stats.totalSeconds + elapsedSeconds,
    lastCompletedDate: game.dateKey,
  };

  if (won) {
    const continued = previousCompletedDate === getAdjacentDateKey(game.dateKey, -1);
    stats.currentStreak = continued ? stats.currentStreak + 1 : 1;
    stats.maxStreak = Math.max(stats.maxStreak, stats.currentStreak);
    stats.distribution = {
      ...stats.distribution,
      [game.guesses.length]: (stats.distribution[game.guesses.length] || 0) + 1,
    };
  } else {
    stats.currentStreak = 0;
  }

  game = { ...game, recorded: true };
  saveJson(STORAGE_KEYS.stats(langCode), stats);
}

function switchMode(mode) {
  if (settings.mode === mode) return;

  settings = { ...settings, mode };
  saveJson(STORAGE_KEYS.settings, settings);
  game = loadGameForMode(mode);
  currentInput = "";
  render();
}

function handleHardModeChange() {
  settings = { ...settings, hardMode: elements.hardModeToggle.checked };
  saveJson(STORAGE_KEYS.settings, settings);

  if (game.guesses.length === 0 && game.status === "playing") {
    game = { ...game, hardMode: settings.hardMode };
    saveCurrentGame();
  } else {
    elements.hardModeToggle.checked = game.hardMode;
    showToast(lang.ui.hardModeChangeWarning);
  }

  render();
}

function toggleTheme() {
  settings = { ...settings, theme: settings.theme === "dark" ? "light" : "dark" };
  document.documentElement.dataset.theme = settings.theme;
  const ui = lang.ui;
  elements.themeButton.setAttribute(
    "aria-label",
    settings.theme === "dark" ? ui.ariaToggleLightMode : ui.ariaToggleDarkMode,
  );
  saveJson(STORAGE_KEYS.settings, settings);
}

function startPracticeGame() {
  game = createPracticeGame();
  currentInput = "";
  saveCurrentGame();
  render();
}

function render() {
  renderHeader();
  renderBoard();
  renderKeyboard();
  renderPostGameActions();
  updateTimer();
}

function renderHeader() {
  const isDaily = game.mode === "daily";
  const ui = lang.ui;
  elements.dailyModeButton.classList.toggle("is-active", isDaily);
  elements.practiceModeButton.classList.toggle("is-active", !isDaily);
  elements.modeLabel.textContent = isDaily ? ui.modeDaily : ui.modePractice;
  elements.puzzleLabel.textContent = isDaily ? ui.puzzleLabel(game.puzzleNumber) : ui.puzzlePracticeLabel;
  elements.gameTitle.textContent = getTitleText();
  elements.hardModeToggle.checked = game.hardMode;
}

function getTitleText() {
  const ui = lang.ui;
  if (game.status === "won" || game.status === "lost") {
    const display = [...game.solution].map(lang.charToDisplay).join("");
    return ui.titleAnswer(display);
  }
  return game.mode === "daily" ? ui.titleGuessToday : ui.titlePractice;
}

function renderBoard() {
  const rows = [];
  const activeRow = game.guesses.length;

  for (let rowIndex = 0; rowIndex < ATTEMPT_LIMIT; rowIndex += 1) {
    const submitted = game.guesses[rowIndex];
    const letters = submitted ? [...submitted.word] : getDraftLetters(rowIndex, activeRow);
    const statuses = submitted ? submitted.result : [];
    const rowClasses = ["board-row"];

    if (rowIndex === revealRow) rowClasses.push("is-revealing");
    if (rowIndex === shakeRow) rowClasses.push("is-shaking");

    rows.push(`
      <div class="${rowClasses.join(" ")}" role="row">
        ${Array.from({ length: WORD_LENGTH }, (_, tileIndex) => renderTile({
          letter: letters[tileIndex] || "",
          status: statuses[tileIndex],
          rowIndex,
          tileIndex,
        })).join("")}
      </div>
    `);
  }

  elements.board.innerHTML = rows.join("");
}

function renderTile({ letter, status, rowIndex, tileIndex }) {
  const classes = ["tile"];
  if (letter) classes.push("is-filled");
  if (status) classes.push(status);

  const display = letter ? lang.charToDisplay(letter) : "";
  const label = status
    ? lang.ui.tileLabel(rowIndex + 1, tileIndex + 1, display, status)
    : lang.ui.emptyTileLabel(rowIndex + 1, tileIndex + 1, display);

  return `
    <div
      class="${classes.join(" ")}"
      role="gridcell"
      aria-label="${label}"
      style="--tile-delay: ${tileIndex * 120}ms"
    >${display}</div>
  `;
}

function getDraftLetters(rowIndex, activeRow) {
  if (game.status === "playing" && rowIndex === activeRow) {
    return [...currentInput];
  }
  return [];
}

function renderKeyboard() {
  const statuses = getKeyboardStatuses(game.guesses);
  const rows = lang.keyboardRows.map((row, rowIndex) => {
    const isLastRow = rowIndex === lang.keyboardRows.length - 1;
    const keys = [...row].map((letter) => renderKey(letter, statuses[letter])).join("");
    const enter = isLastRow ? renderKey("Enter", null, "wide") : "";
    const backspace = isLastRow ? renderKey("Backspace", null, "wide") : "";
    return `<div class="keyboard-row">${enter}${keys}${backspace}</div>`;
  });

  elements.keyboard.innerHTML = rows.join("");
}

function renderKey(key, status, size = "") {
  const isBackspace = key === "Backspace";
  const isEnter = key === "Enter";
  let label;
  if (lang.code === "fa") {
    label = isBackspace ? "←" : isEnter ? "↵" : key;
  } else {
    label = isBackspace ? "DEL" : key;
  }
  const classes = ["key"];
  if (status) classes.push(status);
  if (size) classes.push(size);

  const displayLabel = (isBackspace || isEnter) ? label : lang.charToDisplay(key);

  return `
    <button class="${classes.join(" ")}" type="button" data-key="${key}" aria-label="${key}">
      ${displayLabel}
    </button>
  `;
}

function renderPostGameActions() {
  const isOver = game.status !== "playing";
  elements.postGameActions.hidden = !isOver;
  elements.newPracticeButton.hidden = game.mode !== "practice";
}

function openStats() {
  renderStats();
  elements.statsModal.showModal();
}

function renderStats() {
  const ui = lang.ui;
  const winRate = stats.played ? Math.round((stats.wins / stats.played) * 100) : 0;
  const averageSeconds = stats.played ? Math.round(stats.totalSeconds / stats.played) : 0;
  const metrics = [
    [ui.statPlayed, stats.played],
    [ui.statWinRate, `${winRate}%`],
    [ui.statCurrent, stats.currentStreak],
    [ui.statMax, stats.maxStreak],
    [ui.statAvgTime, formatTime(averageSeconds)],
  ];

  elements.statsGrid.innerHTML = metrics.map(([label, value]) => `
    <div class="stat-card">
      <strong>${value}</strong>
      <span>${label}</span>
    </div>
  `).join("");

  const max = Math.max(1, ...Object.values(stats.distribution));
  elements.distribution.innerHTML = Object.entries(stats.distribution).map(([attempt, count]) => `
    <div class="distribution-row">
      <span>${attempt}</span>
      <div class="bar-track">
        <div class="bar" style="width:${Math.max(8, (count / max) * 100)}%">${count}</div>
      </div>
    </div>
  `).join("");
}

async function shareResult() {
  const text = createShareText(game, lang.shareTitle);

  try {
    await navigator.clipboard.writeText(text);
    showToast(lang.ui.resultCopied);
  } catch {
    fallbackCopy(text);
    showToast(lang.ui.resultSelected);
  }
}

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
    // execCommand unavailable; toast signals user to copy manually
  }
  textarea.remove();
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("is-visible");
  elements.liveStatus.textContent = message;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    elements.toast.classList.remove("is-visible");
  }, 2200);
}

function startTimer() {
  window.clearInterval(timerId);
  timerId = window.setInterval(updateTimer, 1000);
}

function updateTimer() {
  const endTime = game.endedAt || Date.now();
  const elapsed = Math.max(0, Math.floor((endTime - game.startedAt) / 1000));
  elements.timerValue.textContent = formatTime(elapsed);
}

function formatTime(totalSeconds) {
  const minutes = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function launchConfetti() {
  const canvas = elements.confettiCanvas;
  const context = canvas.getContext("2d");
  const ratio = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const colors = ["#4f9d5d", "#c7a84b", "#f1f4f8", "#6ea8fe", "#ec6f75"];
  const particles = Array.from({ length: 140 }, () => ({
    x: Math.random() * width,
    y: -20 - Math.random() * height * 0.3,
    size: 5 + Math.random() * 6,
    speed: 2 + Math.random() * 5,
    drift: -2 + Math.random() * 4,
    rotation: Math.random() * Math.PI,
    spin: -0.2 + Math.random() * 0.4,
    color: colors[Math.floor(Math.random() * colors.length)],
  }));

  canvas.width = width * ratio;
  canvas.height = height * ratio;
  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;
  context.scale(ratio, ratio);

  let frame = 0;
  function draw() {
    frame += 1;
    context.clearRect(0, 0, width, height);

    for (const particle of particles) {
      particle.x += particle.drift;
      particle.y += particle.speed;
      particle.rotation += particle.spin;

      context.save();
      context.translate(particle.x, particle.y);
      context.rotate(particle.rotation);
      context.fillStyle = particle.color;
      context.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size * 0.65);
      context.restore();
    }

    if (frame < 170) {
      requestAnimationFrame(draw);
    } else {
      context.clearRect(0, 0, width, height);
    }
  }

  requestAnimationFrame(draw);
}

function saveCurrentGame() {
  if (game.mode === "practice") {
    saveJson(STORAGE_KEYS.practice(langCode), game);
    return;
  }
  saveJson(STORAGE_KEYS.daily(langCode, game.dateKey), game);
}

function getAdjacentDateKey(dateKey, offsetDays) {
  const date = new Date(`${dateKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
}

function loadJson(key, fallback) {
  try {
    const value = localStorage.getItem(key);
    return value ? { ...structuredClone(fallback || {}), ...JSON.parse(value) } : structuredClone(fallback);
  } catch {
    return structuredClone(fallback);
  }
}

function saveJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    showToast(lang.ui.saveFailed);
  }
}
