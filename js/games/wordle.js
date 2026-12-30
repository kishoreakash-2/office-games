import { el, optionChips, copyText } from "../utils.js";
import { playSfx } from "../sound.js";
import { getDailySeed, seededRandom, todayKey, recordGamePlay, recordGameResult, recordDailyComplete, isDailyComplete } from "../stats.js";

const WORDLE_ART = "./assets/wordle_card.svg";

const WORD_LIST = [
  "BREAK", "CHAIR", "CHART", "CLASS", "CLOCK", "CLOUD", "COACH", "COUNT", "CRAFT", "CREAM",
  "DAILY", "DEBIT", "DRAFT", "DREAM", "DRIVE", "EMAIL", "EXCEL", "FOCUS", "FRAME", "FRESH",
  "GLASS", "GRADE", "GRAPH", "GROUP", "GUIDE", "HAPPY", "HOTEL", "HOUSE", "IMAGE", "INDEX",
  "INPUT", "JUICE", "LAPSE", "LASER", "LATER", "LEARN", "LEVEL", "LIGHT", "LOGIN", "LUNCH",
  "MAGIC", "MATCH", "MERGE", "MODEL", "MONEY", "MOUSE", "MUSIC", "NOTES", "OFFER", "ORDER",
  "PANEL", "PAPER", "PARTY", "PAUSE", "PEACE", "PHONE", "PILOT", "PITCH", "PLANT", "PLATE",
  "POINT", "POWER", "PRICE", "PRINT", "PRIZE", "PROOF", "QUERY", "QUICK", "QUIET", "QUOTE",
  "RADIO", "RANGE", "RATIO", "REACT", "REPLY", "RESET", "ROUTE", "SCALE", "SCORE", "SCOPE",
  "SHARE", "SHEET", "SHIFT", "SHORT", "SKILL", "SLACK", "SLIDE", "SMART", "SMILE", "SNACK",
  "SOUND", "SPACE", "SPARK", "SPEED", "SPICE", "SPLIT", "SQUAD", "STACK", "STAGE", "STAMP",
  "START", "STATE", "STOCK", "STORE", "STORY", "STYLE", "SUGAR", "SUITE", "SUPER", "TABLE",
  "TASTE", "TEACH", "TIMER", "TOAST", "TODAY", "TOKEN", "TOPIC", "TOTAL", "TOUCH", "TRACE",
  "TRACK", "TRADE", "TRAIN", "TREND", "TRIAL", "TRUST", "TIMER", "VALUE", "VIDEO", "VOICE",
  "WATER", "WHEEL", "WORLD", "WRITE", "YIELD", "AUDIT", "BONUS", "BRIEF", "CACHE", "CHILL"
];

const KB_ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

export const meta = {
  id: "wordle",
  name: "Office Wordle",
  tag: "Solo Word · Daily",
  shortDesc: "Guess the hidden 5-letter office & party word in 6 tries. Same Daily word for everyone every day!",
  cover: WORDLE_ART,
  minPlayers: 1,
  maxPlayers: 1,
  solo: true,
  accent: "#2D9E72",
  icon: `<rect x="3" y="7" width="4" height="10" rx="1"/><rect x="10" y="7" width="4" height="10" rx="1"/><rect x="17" y="7" width="4" height="10" rx="1"/>`,
  rules: [
    "Guess the 5-letter word in 6 attempts using your keyboard or the on-screen keys.",
    "Green = right letter in the right spot. Gold = letter is in the word elsewhere. Slate = not in the word.",
    "Daily Challenge uses today's date so everyone gets the same word — share your emoji grid!"
  ],
  defaultOptions: {
    mode: "daily"
  }
};

let activeCleanup = null;

export function cleanup() {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Mode",
      [
        { value: "daily", label: isDailyComplete("wordle") ? "Daily Word ✓" : "Daily Word 🔥" },
        { value: "practice", label: "Endless Practice" }
      ],
      opts.mode || "daily",
      (v) => onChange({ mode: v })
    )
  );
  return wrap;
}

export function evaluateGuess(guess, target) {
  const res = Array(5).fill("miss");
  const tArr = target.split("");
  const gArr = guess.split("");
  for (let i = 0; i < 5; i++) {
    if (gArr[i] === tArr[i]) {
      res[i] = "hit";
      tArr[i] = null;
      gArr[i] = null;
    }
  }
  for (let i = 0; i < 5; i++) {
    if (!gArr[i]) continue;
    const idx = tArr.indexOf(gArr[i]);
    if (idx !== -1) {
      res[i] = "near";
      tArr[idx] = null;
    }
  }
  return res;
}

function pickWord(mode) {
  if (mode === "daily") {
    const rng = seededRandom(getDailySeed("wordle", todayKey()));
    return WORD_LIST[Math.floor(rng() * WORD_LIST.length)];
  }
  return WORD_LIST[Math.floor(Math.random() * WORD_LIST.length)];
}

export function renderSolo(container, rawOpts, onExit) {
  cleanup();
  const opts = { ...meta.defaultOptions, ...(rawOpts || {}) };
  let mode = opts.mode || "daily";
  let target = pickWord(mode);
  let guesses = [];
  let evals = [];
  let current = "";
  let status = "play"; // "play" | "won" | "lost"
  let notice = "";
  let keyRank = {}; // letter -> "hit" | "near" | "miss"

  const rankWeight = { hit: 3, near: 2, miss: 1 };

  function submitGuess() {
    if (status !== "play") return;
    if (current.length !== 5) {
      notice = "Type 5 letters first.";
      playSfx("buzz");
      paint();
      return;
    }
    const ev = evaluateGuess(current, target);
    guesses.push(current);
    evals.push(ev);
    for (let i = 0; i < 5; i++) {
      const ch = current[i];
      if (!keyRank[ch] || rankWeight[ev[i]] > rankWeight[keyRank[ch]]) {
        keyRank[ch] = ev[i];
      }
    }
    notice = "";
    if (current === target) {
      status = "won";
      playSfx("win");
      recordGamePlay("wordle");
      recordGameResult("wordle", { won: true, score: (7 - guesses.length) * 100 });
      if (mode === "daily") recordDailyComplete("wordle");
    } else if (guesses.length >= 6) {
      status = "lost";
      playSfx("lose");
      recordGamePlay("wordle");
      recordGameResult("wordle", { won: false });
      if (mode === "daily") recordDailyComplete("wordle");
    } else {
      playSfx("card");
    }
    current = "";
    paint();
  }

  function handleKey(k) {
    if (status !== "play") return;
    if (k === "ENTER") submitGuess();
    else if (k === "BACK" || k === "BACKSPACE") {
      current = current.slice(0, -1);
      paint();
    } else if (/^[A-Z]$/.test(k) && current.length < 5) {
      current += k;
      playSfx("click");
      paint();
    }
  }

  function restart(nextMode = "practice") {
    mode = nextMode;
    target = pickWord(mode);
    guesses = [];
    evals = [];
    current = "";
    status = "play";
    notice = "";
    keyRank = {};
    paint();
  }

  function buildShareText() {
    const icon = { hit: "🟩", near: "🟨", miss: "⬜" };
    const rows = evals.map((row) => row.map((r) => icon[r]).join("")).join("\n");
    const hdr = mode === "daily" ? `Office Wordle ${todayKey()}` : "Office Wordle Practice";
    return `${hdr} ${status === "won" ? guesses.length : "X"}/6\n${rows}\nhttps://kishoreakash-2.github.io/office-games/`;
  }

  function paint() {
    container.textContent = "";
    const root = el("div", null, "wd-root");
    const top = el("div", null, "mgr-topbar");
    const title = el("div", null, "mgr-brand");
    title.append(
      el("strong", "Office Wordle", "mgr-title"),
      el("span", mode === "daily" ? `Daily · ${todayKey()}` : "Practice Mode", "mgr-sub")
    );
    const back = el("button", "Back to Games", "tb-btn", () => {
      cleanup();
      if (onExit) onExit();
    });
    back.type = "button";
    top.append(title, back);
    root.append(top);

    if (notice) root.append(el("p", notice, "msg-banner err"));

    const board = el("div", null, "wd-board");
    for (let r = 0; r < 6; r++) {
      const row = el("div", null, "wd-row");
      const word = r < guesses.length ? guesses[r] : r === guesses.length ? current : "";
      const ev = r < evals.length ? evals[r] : null;
      for (let c = 0; c < 5; c++) {
        const ch = word[c] || "";
        const tile = el("div", ch, "wd-tile" + (ch ? " filled" : "") + (ev ? ` st-${ev[c]}` : ""));
        row.append(tile);
      }
      board.append(row);
    }
    root.append(board);

    if (status !== "play") {
      const resCard = el("div", null, "surface center-card wd-result");
      resCard.append(
        el("span", status === "won" ? "Solved!" : "Nice try", "phase-tag"),
        el("h2", status === "won" ? `Got it in ${guesses.length}/6!` : `Word was ${target}`)
      );
      const btns = el("div", null, "share-row");
      const share = el("button", "Share Grid", "btn ghost", async () => {
        await copyText(buildShareText());
        share.textContent = "Copied!";
        setTimeout(() => { share.textContent = "Share Grid"; }, 1600);
      });
      share.type = "button";
      const again = el("button", "Play Practice", "btn go", () => restart("practice"));
      again.type = "button";
      btns.append(again, share);
      resCard.append(btns);
      root.append(resCard);
    }

    const kb = el("div", null, "wd-kb");
    KB_ROWS.forEach((letters, rowIdx) => {
      const kr = el("div", null, "wd-kb-row");
      if (rowIdx === 2) {
        const ent = el("button", "ENTER", "wd-key wide", () => handleKey("ENTER"));
        ent.type = "button";
        kr.append(ent);
      }
      letters.split("").forEach((ch) => {
        const btn = el("button", ch, "wd-key" + (keyRank[ch] ? ` st-${keyRank[ch]}` : ""), () => handleKey(ch));
        btn.type = "button";
        kr.append(btn);
      });
      if (rowIdx === 2) {
        const bk = el("button", "⌫", "wd-key wide", () => handleKey("BACK"));
        bk.type = "button";
        kr.append(bk);
      }
      kb.append(kr);
    });
    root.append(kb);
    container.append(root);
  }

  const onKeyDown = (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toUpperCase();
    if (k === "ENTER" || k === "BACKSPACE" || /^[A-Z]$/.test(k)) {
      e.preventDefault();
      handleKey(k);
    }
  };
  window.addEventListener("keydown", onKeyDown);
  activeCleanup = () => window.removeEventListener("keydown", onKeyDown);
  paint();
}
