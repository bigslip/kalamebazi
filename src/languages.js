function normalizePersian(word) {
  return String(word || "")
    .trim()
    .replace(/‌/g, "")           // strip ZWNJ
    .replace(/[ً-ٰٟ]/g, "") // strip harakat/diacritics
    .replace(/ك/g, "ک")     // Arabic kaf → Persian kaf
    .replace(/ي/g, "ی")     // Arabic ya → Persian ya
    .replace(/ة/g, "ه")     // Arabic ta marbuta → Persian ha
    .replace(/[أإ]/g, "ا"); // Arabic alef+hamza → plain alef (آ U+0622 is distinct)
}

const enUI = {
  title: "Wordly",
  puzzleLabel: (n) => `Puzzle #${n}`,
  puzzlePracticeLabel: "Random practice",
  dailyPuzzleLabel: "Daily puzzle",
  modeDaily: "Daily",
  modePractice: "Practice",
  titleGuessToday: "Guess today's word",
  titlePractice: "Practice round",
  titleAnswer: (word) => `Answer: ${word}`,
  hardModeLabel: "Hard mode",
  shareButton: "Share result",
  newPracticeButton: "New practice",
  notEnoughLetters: "Not enough letters",
  notInWordList: "Not in word list",
  hardModeChangeWarning: "Hard mode can only change before a game starts",
  resultCopied: "Result copied",
  resultSelected: "Result selected",
  saveFailed: "Failed to save progress",
  correct: (word) => `Correct: ${word}`,
  theWordWas: (word) => `The word was ${word}`,
  hardModeCorrect: (ordinal, letter) => `${ordinal} letter must be ${letter.toUpperCase()}`,
  hardModeMustContain: (letter) => `Guess must contain ${letter.toUpperCase()}`,
  howToTitle: "How to play",
  statsTitle: "Statistics",
  guessDistribution: "Guess distribution",
  statPlayed: "Played",
  statWinRate: "Win rate",
  statCurrent: "Current",
  statMax: "Max",
  statAvgTime: "Avg time",
  howToBody: `<p>Guess the hidden word in six tries. Each guess must be a valid five-letter word.</p>
    <div class="examples" aria-label="Examples">
      <div class="example-row">
        <span class="mini-tile correct">C</span><span class="mini-tile">R</span>
        <span class="mini-tile">A</span><span class="mini-tile">N</span><span class="mini-tile">E</span>
      </div>
      <p><strong>C</strong> is in the word and in the right spot.</p>
      <div class="example-row">
        <span class="mini-tile">S</span><span class="mini-tile present">L</span>
        <span class="mini-tile">A</span><span class="mini-tile">T</span><span class="mini-tile">E</span>
      </div>
      <p><strong>L</strong> is in the word but in the wrong spot.</p>
      <div class="example-row">
        <span class="mini-tile">B</span><span class="mini-tile">R</span>
        <span class="mini-tile absent">I</span><span class="mini-tile">N</span><span class="mini-tile">K</span>
      </div>
      <p><strong>I</strong> is not in the word.</p>
    </div>
    <p>Hard mode requires every revealed hint to be used in later guesses.</p>`,
  closeHowTo: "Close how to play",
  closeStats: "Close statistics",
  tileLabel: (row, tile, letter, status) => `Row ${row}, tile ${tile}, ${letter}, ${status}`,
  emptyTileLabel: (row, tile, letter) => `Row ${row}, tile ${tile}${letter ? `, ${letter}` : ", empty"}`,
  ariaBoard: "Wordly board",
  ariaKeyboard: "On-screen keyboard",
  ariaModeGroup: "Game mode",
  ariaGameOptions: "Game options",
  ariaPostGame: "Post-game actions",
  ariaHowToButton: "How to play",
  ariaStatsButton: "Statistics",
  ariaToggleLightMode: "Toggle light mode",
  ariaToggleDarkMode: "Toggle dark mode",
  ariaLangButton: "Switch to Persian / تغییر به فارسی",
  ariaElapsed: "Elapsed time",
  langButtonLabel: "FA",
};

function toFarsiDigits(n) {
  return String(n).replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
}

const faUI = {
  title: "واردلی",
  puzzleLabel: (n) => `پازل #${toFarsiDigits(n)}`,
  puzzlePracticeLabel: "تمرین تصادفی",
  dailyPuzzleLabel: "پازل روزانه",
  modeDaily: "روزانه",
  modePractice: "تمرین",
  titleGuessToday: "کلمه امروز را حدس بزنید",
  titlePractice: "دور تمرینی",
  titleAnswer: (word) => `پاسخ: ${word}`,
  hardModeLabel: "حالت سخت",
  shareButton: "اشتراک‌گذاری نتیجه",
  newPracticeButton: "تمرین جدید",
  notEnoughLetters: "حروف کافی نیست",
  notInWordList: "در لیست کلمات نیست",
  hardModeChangeWarning: "حالت سخت فقط قبل از شروع بازی قابل تغییر است",
  resultCopied: "نتیجه کپی شد",
  resultSelected: "نتیجه انتخاب شد",
  saveFailed: "ذخیره‌سازی ناموفق بود",
  correct: (word) => `درست: ${word}`,
  theWordWas: (word) => `کلمه ${word} بود`,
  hardModeCorrect: (ordinal, letter) => `حرف ${ordinal} باید ${letter} باشد`,
  hardModeMustContain: (letter) => `حدس باید شامل ${letter} باشد`,
  howToTitle: "نحوه بازی",
  statsTitle: "آمار",
  guessDistribution: "توزیع حدس‌ها",
  statPlayed: "بازی‌شده",
  statWinRate: "درصد برد",
  statCurrent: "دنباله",
  statMax: "بیشترین",
  statAvgTime: "میانگین زمان",
  howToBody: `<p>کلمه پنهان را در شش تلاش حدس بزنید. هر حدس باید یک کلمه پنج‌حرفی معتبر فارسی باشد.</p>
    <div class="examples" aria-label="مثال‌ها">
      <div class="example-row">
        <span class="mini-tile correct">ک</span><span class="mini-tile">ا</span>
        <span class="mini-tile">ر</span><span class="mini-tile">گ</span><span class="mini-tile">ر</span>
      </div>
      <p><strong>ک</strong> در کلمه است و در جای درست قرار دارد.</p>
      <div class="example-row">
        <span class="mini-tile">ب</span><span class="mini-tile present">ا</span>
        <span class="mini-tile">ر</span><span class="mini-tile">ا</span><span class="mini-tile">ن</span>
      </div>
      <p><strong>ا</strong> در کلمه است ولی در جای اشتباه.</p>
      <div class="example-row">
        <span class="mini-tile">م</span><span class="mini-tile">ا</span>
        <span class="mini-tile absent">ش</span><span class="mini-tile">ی</span><span class="mini-tile">ن</span>
      </div>
      <p><strong>ش</strong> در کلمه نیست.</p>
    </div>
    <p>در حالت سخت، باید از تمام نشانه‌های آشکارشده در حدس‌های بعدی استفاده کنید.</p>`,
  closeHowTo: "بستن راهنما",
  closeStats: "بستن آمار",
  tileLabel: (row, tile, letter, status) => `ردیف ${row}، خانه ${tile}، ${letter}، ${status}`,
  emptyTileLabel: (row, tile, letter) => `ردیف ${row}، خانه ${tile}${letter ? `، ${letter}` : "، خالی"}`,
  ariaBoard: "تخته واردلی",
  ariaKeyboard: "صفحه‌کلید روی صفحه",
  ariaModeGroup: "حالت بازی",
  ariaGameOptions: "تنظیمات بازی",
  ariaPostGame: "اقدامات پس از بازی",
  ariaHowToButton: "نحوه بازی",
  ariaStatsButton: "آمار",
  ariaToggleLightMode: "تغییر به حالت روشن",
  ariaToggleDarkMode: "تغییر به حالت تاریک",
  ariaLangButton: "Switch to English / تغییر به انگلیسی",
  ariaElapsed: "زمان سپری‌شده",
  langButtonLabel: "EN",
};

export const LANGUAGES = {
  en: {
    code: "en",
    dir: "ltr",
    htmlLang: "en",
    wordBankModule: null,
    epoch: Date.UTC(2021, 5, 19),
    keyboardRows: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
    charToDisplay: (c) => c.toUpperCase(),
    validateChar: (k) => /^[a-zA-Z]$/.test(k),
    normalizeInput: (w) => String(w || "").trim().toLowerCase(),
    ordinals: ["1st", "2nd", "3rd", "4th", "5th"],
    shareTitle: "Wordly",
    ui: enUI,
  },
  fa: {
    code: "fa",
    dir: "rtl",
    htmlLang: "fa",
    wordBankModule: "./words-fa.js",
    epoch: Date.UTC(2021, 5, 19),
    keyboardRows: [
      "ضصثقفغعهخحجچ",
      "شسیبلاتنمکگ",
      "ظطزرذدپوژآ",
    ],
    charToDisplay: (c) => c,
    validateChar: (k) => /^[ابپتثجچحخدذرزژسشصضطظعغفقکگلمنوهیآ]$/.test(k),
    normalizeInput: normalizePersian,
    ordinals: ["اول", "دوم", "سوم", "چهارم", "پنجم"],
    shareTitle: "واردلی",
    ui: faUI,
  },
};
