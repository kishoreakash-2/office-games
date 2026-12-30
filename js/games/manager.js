import { el, imgEl, optionChips, storageGet, storageSet, pickRandom } from "../utils.js";
import { playSfx } from "../sound.js";
import { getDailySeed, seededRandom, todayKey, recordGamePlay, recordGameResult, recordDailyComplete } from "../stats.js";

const MGR_ART = {
  away: "./assets/manager_away.jpg",
  approaching: "./assets/manager_approaching.jpg",
  watching: "./assets/manager_watching.jpg"
};

const MGR_ART_FEMALE = {
  away: "./assets/manager_f_away.jpg",
  approaching: "./assets/manager_f_approaching.jpg",
  watching: "./assets/manager_f_watching.jpg"
};

const SNAKE_SKINS = {
  mint: { label: "Mint", head: "#69D8A8", body: "61, 155, 118", eye: "#121011" },
  coral: { label: "Coral", head: "#FFA891", body: "246, 145, 118", eye: "#223E5B" },
  sky: { label: "Sky", head: "#8ED1FC", body: "58, 134, 196", eye: "#121011" },
  gold: { label: "Honey", head: "#F7DC8C", body: "212, 162, 76", eye: "#223E5B" }
};

export const meta = {
  id: "manager",
  name: "Escape the Manager",
  tag: "Solo Stealth · Daily",
  shortDesc: "Play infinity Snake while the manager is away. Hit Shift or Tab when footsteps approach and pretend to work!",
  cover: MGR_ART.away,
  minPlayers: 1,
  maxPlayers: 1,
  solo: true,
  accent: "#3d9b76",
  icon: `<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/><path d="M7 10h3l1-2 2 4 1-2h3"/>`,
  rules: [
    "Steer the infinity Snake with Arrow Keys / WASD (or swipe / D-pad on mobile). Walls wrap around endlessly!",
    "Watch the Manager strip at the top: Away (safe), Approaching (footsteps warning), Watching (danger!).",
    "Grab rare ☕ Coffee Cups for a brief slow-mo shield and +30 bonus points!",
    "Press Shift, Tab, or Space (or tap Switch Tab) to hide Snake behind your fake work screen before you get caught.",
    "Click cells or press keys on the work tab to look extra busy until the manager walks away for a +50 stealth bonus."
  ],
  defaultOptions: {
    boss: "normal",
    speed: "steady",
    disguise: "sheet",
    skin: "mint",
    shift: "free"
  }
};

const BOSS_MODES = {
  chill: {
    label: "Chill",
    awayMs: [12000, 19000],
    warnMs: 2200,
    watchMs: [2000, 3200],
    graceMs: 550
  },
  normal: {
    label: "Normal",
    awayMs: [9000, 15000],
    warnMs: 1800,
    watchMs: [2400, 3800],
    graceMs: 450
  },
  micro: {
    label: "Micromanager",
    awayMs: [6000, 10000],
    warnMs: 1400,
    watchMs: [2800, 4200],
    graceMs: 350
  }
};

const AWAY_LINES = [
  "Grabbing filter coffee at the pantry",
  "Stuck on a client Zoom call",
  "Reviewing someone else's timesheet",
  "Chatting near the elevator",
  "Reading forwarded emails"
];

const CAUGHT_QUOTES = [
  "\"Wait a second… is that a snake in Excel?\"",
  "\"Let's circle back to my cabin. Right now.\"",
  "\"I thought you were fixing the Q4 pivot table!\"",
  "\"Good thing appraisals are next week.\"",
  "\"Very productive sprint you're having there.\""
];

const SELF_QUOTES = [
  "You got tangled in your own scope creep!",
  "Infinite loop detected — you bit your own tail.",
  "Too much caffeine, too little turning room!"
];

const ESCAPE_LINES = [
  "Manager nodded and walked away! +50 stealth",
  "\"Looks solid, keep going!\" +50 stealth",
  "Narrow escape — coffee break saved! +50 stealth"
];

const DISGUISES = {
  sheet: { tab: "Q4_Budget_v12.xlsx", short: "Budget Sheet" },
  code: { tab: "quarterly_api.ts", short: "Code Editor" },
  mail: { tab: "Re: Sprint Sync", short: "Email Draft" }
};

const CODE_SNIPPETS = [
  "export async function reconcileQuarterlyMetrics(orgId: string) {",
  "  const ledger = await fetchLedgerSnapshot(orgId, { fiscal: 'Q4' });",
  "  const variance = ledger.rows.reduce((sum, r) => sum + r.delta, 0);",
  "  if (Math.abs(variance) > THRESHOLD_BPS) {",
  "    await notifyFinanceChannel({ orgId, variance, status: 'review' });",
  "  }",
  "  const forecast = projectRunRate(ledger.baseline, 1.084);",
  "  return { orgId, variance, forecast, updatedAt: new Date().toISOString() };",
  "}",
  "// TODO: confirm APAC holiday adjustment with regional lead",
  "const summaryCache = new Map<string, QuarterReport>();",
  "export const getCachedReport = (id: string) => summaryCache.get(id) ?? null;"
];

const MAIL_LINES = [
  "Hi Team,",
  "",
  "Sharing a quick update ahead of tomorrow's sync. We completed the Q4 variance review and aligned the delivery timeline with stakeholders.",
  "",
  "Action items:",
  "- Finalize the vendor cost comparison by 4:30 PM",
  "- Double-check slide 7 metrics before client sign-off",
  "- Sync with QA on the regression checklist",
  "",
  "Let me know if anything looks off. Happy to jump on a quick huddle.",
  "",
  "Best regards,"
];

const SHEET_ROWS = [
  ["Chennai Branch", "4,82,500", "5,10,000", "+5.7%", "On Track"],
  ["Bengaluru Hub", "7,45,000", "7,28,400", "-2.2%", "Review"],
  ["Coimbatore Ops", "2,18,900", "2,41,200", "+10.2%", "Ahead"],
  ["Madurai Desk", "1,64,000", "1,69,500", "+3.4%", "On Track"],
  ["Hyderabad QA", "3,92,100", "4,08,750", "+4.2%", "On Track"],
  ["Kochi Support", "2,05,400", "1,98,900", "-3.2%", "Pending"],
  ["Infra & Cloud", "1,48,000", "1,52,300", "+2.9%", "Approved"],
  ["Team Offsite", "86,000", "79,400", "-7.7%", "Saved"]
];

const COLS = 20;
const ROWS = 14;
const BEST_KEY = "fgManagerBest";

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
      "Boss difficulty",
      [
        { value: "chill", label: `Chill (${loadBest("chill")})` },
        { value: "normal", label: `Normal (${loadBest("normal")})` },
        { value: "micro", label: `Micromanager (${loadBest("micro")})` }
      ],
      opts.boss || "normal",
      (v) => onChange({ boss: v })
    ),
    optionChips(
      "Snake speed",
      [
        { value: "steady", label: "Steady" },
        { value: "fast", label: "Fast" }
      ],
      opts.speed || "steady",
      (v) => onChange({ speed: v })
    ),
    optionChips(
      "Work disguise",
      [
        { value: "sheet", label: "Spreadsheet" },
        { value: "code", label: "Code Editor" },
        { value: "mail", label: "Email Draft" }
      ],
      opts.disguise || "sheet",
      (v) => onChange({ disguise: v })
    ),
    optionChips(
      "Snake skin",
      Object.entries(SNAKE_SKINS).map(([k, v]) => ({ value: k, label: v.label })),
      opts.skin || "mint",
      (v) => onChange({ skin: v })
    ),
    optionChips(
      "Shift mode",
      [
        { value: "free", label: "Standard" },
        { value: "daily", label: "Daily Shift 🔥" }
      ],
      opts.shift || "free",
      (v) => onChange({ shift: v })
    )
  );
  return wrap;
}

function loadBest(boss = null) {
  const key = boss ? `${BEST_KEY}_${boss}` : BEST_KEY;
  const n = Number(storageGet(key, "0"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function saveBest(val, boss = "normal") {
  const v = Math.floor(val);
  if (v > loadBest(boss)) storageSet(`${BEST_KEY}_${boss}`, String(v));
  if (v > loadBest(null)) storageSet(BEST_KEY, String(v));
}

export function renderSolo(container, rawOpts, onExit) {
  cleanup();

  const opts = { ...meta.defaultOptions, ...(rawOpts || {}) };
  const bossKey = opts.boss || "normal";
  const bossCfg = BOSS_MODES[bossKey] || BOSS_MODES.normal;
  const activeArt = bossKey === "micro" ? MGR_ART_FEMALE : MGR_ART;
  const skinCfg = SNAKE_SKINS[opts.skin] || SNAKE_SKINS.mint;
  const isDaily = opts.shift === "daily";
  let rng = isDaily ? seededRandom(getDailySeed(`manager:${bossKey}`, todayKey())) : Math.random;
  const randRange = (min, max) => min + rng() * (max - min);

  const disguise = DISGUISES[opts.disguise] || DISGUISES.sheet;
  const baseStepMs = opts.speed === "fast" ? 155 : 210;
  const minStepMs = opts.speed === "fast" ? 68 : 82;
  let slowUntil = 0;
  const currentStepMs = () => {
    const base = Math.max(minStepMs, baseStepMs - score * 0.22);
    return performance.now() < slowUntil ? base * 1.4 : base;
  };

  // Preload active patrol portraits so state transitions swap instantaneously
  Object.values(activeArt).forEach((src) => {
    const pre = new Image();
    pre.src = src;
  });

  // Game state
  let rafId = null;
  let lastTs = 0;
  let moveAccum = 0;
  let disposed = false;

  let mode = "playing"; // "playing" | "gameover"
  let tab = "snake"; // "snake" | "work"
  let failReason = ""; // "caught" | "self"
  let failQuote = "";
  let newBest = false;

  let score = 0;
  let best = loadBest(bossKey);
  let escapes = 0;
  let foodCount = 0;
  let busyTicks = 0;
  let toastText = "";
  let toastUntil = 0;

  let snake = [];
  let dir = { x: 1, y: 0 };
  let dirQueue = [];
  let food = { x: 14, y: 7, bonus: false, coffee: false };

  // Manager patrol state
  let mgrState = "away"; // "away" | "approaching" | "watching"
  let mgrLine = pickRandom(AWAY_LINES);
  let mgrTimer = 0;
  let mgrDuration = randRange(bossCfg.awayMs[0], bossCfg.awayMs[1]);
  let watchExposedMs = 0;
  let activeCellIdx = 0;
  let typedCodeLen = 0;
  let typedMailLen = 0;

  function resetMatch() {
    mode = "playing";
    tab = "snake";
    failReason = "";
    failQuote = "";
    newBest = false;
    score = 0;
    escapes = 0;
    foodCount = 0;
    busyTicks = 0;
    toastText = "";
    toastUntil = 0;

    if (isDaily) rng = seededRandom(getDailySeed(`manager:${bossKey}`, todayKey()));
    slowUntil = 0;
    snake = [
      { x: 6, y: 7 },
      { x: 5, y: 7 },
      { x: 4, y: 7 }
    ];
    dir = { x: 1, y: 0 };
    dirQueue = [];
    spawnFood();

    mgrState = "away";
    mgrLine = pickRandom(AWAY_LINES);
    mgrTimer = 0;
    mgrDuration = randRange(bossCfg.awayMs[0], bossCfg.awayMs[1]);
    watchExposedMs = 0;
    moveAccum = 0;
    lastTs = 0;

    overlay.hidden = true;
    applyTabUI();
    updateHud();
    updateManagerBar();
    drawSnake();
  }

  function spawnFood() {
    const occupied = new Set(snake.map((s) => `${s.x},${s.y}`));
    const free = [];
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (!occupied.has(`${x},${y}`)) free.push({ x, y });
      }
    }
    if (!free.length) {
      food = { x: 0, y: 0, bonus: false, coffee: false };
      return;
    }
    const spot = free[Math.floor(rng() * free.length)];
    const isCoffee = foodCount > 0 && (foodCount + 1) % 7 === 0;
    food = { x: spot.x, y: spot.y, bonus: !isCoffee && (foodCount + 1) % 5 === 0, coffee: isCoffee };
  }

  function queueDir(nx, ny) {
    if (mode !== "playing" || tab !== "snake") return;
    const prev = dirQueue.length ? dirQueue[dirQueue.length - 1] : dir;
    if (prev.x === -nx && prev.y === -ny) return;
    if (prev.x === nx && prev.y === ny) return;
    if (dirQueue.length < 2) dirQueue.push({ x: nx, y: ny });
  }

  let lastSwitchAt = 0;
  function switchTab(nextTab, fromKey = false) {
    if (mode !== "playing") return;
    if (fromKey && performance.now() - lastSwitchAt < 260) return;
    lastSwitchAt = performance.now();
    tab = nextTab || (tab === "snake" ? "work" : "snake");
    if (tab === "work") watchExposedMs = 0;
    playSfx("click");
    applyTabUI();
    drawSnake();
  }

  function actBusy() {
    if (tab !== "work" || mode !== "playing") return;
    busyTicks += 1;
    if (opts.disguise === "sheet") {
      activeCellIdx = (activeCellIdx + 1) % (SHEET_ROWS.length * 4);
      highlightSheetCell();
      formulaText.textContent = `=SUM(B${2 + (activeCellIdx % SHEET_ROWS.length)}:C${2 + (activeCellIdx % SHEET_ROWS.length)})*1.0${(busyTicks % 9) + 1}`;
    } else if (opts.disguise === "code") {
      typedCodeLen = (typedCodeLen + 1) % CODE_SNIPPETS.length;
      renderCodeCursor();
    } else {
      typedMailLen = (typedMailLen + 1) % MAIL_LINES.length;
      renderMailCursor();
    }
    busyBadge.textContent = `Looking busy · ${busyTicks} edits`;
  }

  function endGame(reason) {
    if (mode === "gameover") return;
    mode = "gameover";
    failReason = reason;
    failQuote = reason === "caught" ? pickRandom(CAUGHT_QUOTES) : pickRandom(SELF_QUOTES);
    playSfx(reason === "caught" ? "buzz" : "lose");
    if (score > best) {
      best = score;
      newBest = true;
      saveBest(best, bossKey);
    }
    recordGamePlay("manager");
    recordGameResult("manager", { score });
    if (isDaily && score >= 50) recordDailyComplete("manager");
    tab = "snake";
    applyTabUI();
    drawSnake();
    showOverlay();
  }

  function stepSnake() {
    if (dirQueue.length) dir = dirQueue.shift();
    const head = snake[0];
    const nx = (head.x + dir.x + COLS) % COLS;
    const ny = (head.y + dir.y + ROWS) % ROWS;

    const willEat = nx === food.x && ny === food.y;
    const checkLen = willEat ? snake.length : snake.length - 1;
    for (let i = 0; i < checkLen; i++) {
      if (snake[i].x === nx && snake[i].y === ny) {
        endGame("self");
        return;
      }
    }

    snake.unshift({ x: nx, y: ny });
    if (willEat) {
      foodCount += 1;
      if (food.coffee) {
        score += 30;
        slowUntil = performance.now() + 6000;
        toastText = "☕ Coffee break! +30 & slow-mo for 6s";
        toastUntil = performance.now() + 2600;
        playSfx("turn");
      } else {
        score += food.bonus ? 25 : 10;
        playSfx("pop");
      }
      if (score > best) {
        best = score;
        newBest = true;
        saveBest(best, bossKey);
      }
      spawnFood();
      updateHud();
    } else {
      snake.pop();
    }
  }

  function tickManager(dt) {
    mgrTimer += dt;
    const progress = Math.min(1, mgrTimer / mgrDuration);

    if (mgrState === "away") {
      if (mgrTimer >= mgrDuration) {
        mgrState = "approaching";
        mgrTimer = 0;
        mgrDuration = bossCfg.warnMs;
        watchExposedMs = 0;
        playSfx("alert");
      }
    } else if (mgrState === "approaching") {
      if (mgrTimer >= mgrDuration) {
        mgrState = "watching";
        mgrTimer = 0;
        mgrDuration = randRange(bossCfg.watchMs[0], bossCfg.watchMs[1]);
        watchExposedMs = 0;
      }
    } else if (mgrState === "watching") {
      if (tab === "snake") {
        watchExposedMs += dt;
        if (watchExposedMs >= bossCfg.graceMs) {
          endGame("caught");
          return;
        }
      } else {
        watchExposedMs = Math.max(0, watchExposedMs - dt * 0.5);
      }

      if (mgrTimer >= mgrDuration) {
        if (tab === "work") {
          escapes += 1;
          score += 50;
          playSfx("win");
          if (score > best) {
            best = score;
            newBest = true;
            saveBest(best, bossKey);
          }
          toastText = pickRandom(ESCAPE_LINES);
          toastUntil = performance.now() + 2600;
          updateHud();
        }
        mgrState = "away";
        mgrLine = pickRandom(AWAY_LINES);
        mgrTimer = 0;
        mgrDuration = randRange(bossCfg.awayMs[0], bossCfg.awayMs[1]);
        watchExposedMs = 0;
      }
    }

    updateManagerBar(progress);
  }

  function loop(ts) {
    if (disposed) return;
    if (!lastTs) lastTs = ts;
    const dt = Math.min(100, ts - lastTs);
    lastTs = ts;

    if (mode === "playing") {
      tickManager(dt);
      if (mode === "playing" && tab === "snake") {
        const stepMs = currentStepMs();
        moveAccum += dt;
        while (moveAccum >= stepMs && mode === "playing") {
          moveAccum -= stepMs;
          stepSnake();
        }
        drawSnake();
      }
    }

    rafId = requestAnimationFrame(loop);
  }

  // ===== Build DOM =====
  const root = el("div", null, "mgr-game");

  // Top bar
  const topBar = el("div", null, "mgr-topbar");
  const titleGroup = el("div", null, "mgr-brand");
  titleGroup.append(
    el("strong", "Escape the Manager", "mgr-title"),
    el("span", `${bossCfg.label} · Infinity Snake`, "mgr-sub")
  );
  const exitBtn = el("button", "Back to Games", "tb-btn", () => {
    cleanup();
    if (onExit) onExit();
  });
  exitBtn.type = "button";
  topBar.append(titleGroup, exitBtn);
  root.append(topBar);

  // Manager Patrol Status Strip (visible on BOTH tabs!)
  const mgrBar = el("div", null, "mgr-strip away");
  const mgrLeft = el("div", null, "mgr-strip-left");
  const mgrAvatar = imgEl(activeArt.away, "Manager status", "mgr-avatar");
  const mgrStatusCol = el("div", null, "mgr-strip-text");
  const mgrHeading = el("strong", "Manager: Away");
  const mgrSub = el("span", mgrLine);
  mgrStatusCol.append(mgrHeading, mgrSub);
  mgrLeft.append(mgrAvatar, mgrStatusCol);

  const mgrTrack = el("div", null, "mgr-progress-track");
  const mgrFill = el("div", null, "mgr-progress-fill");
  mgrTrack.append(mgrFill);
  mgrBar.append(mgrLeft, mgrTrack);
  root.append(mgrBar);

  // Fake Browser Tab Switcher Bar
  const tabBar = el("div", null, "mgr-tabbar");
  const snakeTabBtn = el("button", "Snake.exe", "mgr-tab on", () => switchTab("snake"));
  snakeTabBtn.type = "button";
  const workTabBtn = el("button", disguise.tab, "mgr-tab", () => switchTab("work"));
  workTabBtn.type = "button";
  const keyHint = el("span", "Shift / Tab to switch", "mgr-keyhint");
  tabBar.append(snakeTabBtn, workTabBtn, keyHint);
  root.append(tabBar);

  // HUD strip
  const hud = el("div", null, "mgr-hud");
  const scoreEl = el("span", "Score: 0", "mgr-hud-item");
  const bestEl = el("span", `Best: ${best}`, "mgr-hud-item gold");
  const escEl = el("span", "Escapes: 0", "mgr-hud-item");
  const spdEl = el("span", "Speed: 1.0x", "mgr-hud-item");
  const lenEl = el("span", "Length: 3", "mgr-hud-item");
  hud.append(scoreEl, bestEl, escEl, spdEl, lenEl);
  root.append(hud);

  const toastEl = el("div", "", "mgr-toast");
  toastEl.hidden = true;
  root.append(toastEl);

  // ===== View 1: Snake Stage =====
  const snakePane = el("div", null, "mgr-pane mgr-snake-pane");
  const canvasWrap = el("div", null, "mgr-canvas-wrap");
  const canvas = document.createElement("canvas");
  canvas.className = "mgr-canvas";
  canvas.width = COLS * 32;
  canvas.height = ROWS * 32;
  canvas.setAttribute("aria-label", "Infinity Snake game board");
  const ctx2d = canvas.getContext("2d");

  // Game Over Overlay inside canvasWrap
  const overlay = el("div", null, "mgr-overlay");
  overlay.hidden = true;
  const ovImg = imgEl(activeArt.watching, "Manager watching", "mgr-ov-img");
  const ovBadge = el("span", "", "phase-tag");
  const ovTitle = el("h2", "");
  const ovQuote = el("p", "", "mgr-quote");
  const ovStats = el("div", null, "mgr-ov-stats");
  const ovRetry = el("button", "Play Again", "btn go", () => resetMatch());
  ovRetry.type = "button";
  const ovBack = el("button", "Back to Games", "btn ghost", () => {
    cleanup();
    if (onExit) onExit();
  });
  ovBack.type = "button";
  overlay.append(ovImg, ovBadge, ovTitle, ovQuote, ovStats, ovRetry, ovBack);
  canvasWrap.append(canvas, overlay);
  snakePane.append(canvasWrap);

  // Mobile Controls + Big Boss Key Button
  const controlsRow = el("div", null, "mgr-controls");
  const dpad = el("div", null, "mgr-dpad");
  const btnUp = el("button", "▲", "dpad-btn up", () => queueDir(0, -1));
  const btnLeft = el("button", "◀", "dpad-btn left", () => queueDir(-1, 0));
  const btnDown = el("button", "▼", "dpad-btn down", () => queueDir(0, 1));
  const btnRight = el("button", "▶", "dpad-btn right", () => queueDir(1, 0));
  [btnUp, btnLeft, btnDown, btnRight].forEach((b) => (b.type = "button"));
  btnUp.setAttribute("aria-label", "Move up");
  btnLeft.setAttribute("aria-label", "Move left");
  btnDown.setAttribute("aria-label", "Move down");
  btnRight.setAttribute("aria-label", "Move right");
  dpad.append(btnUp, btnLeft, btnDown, btnRight);

  const bossKeyBtn = el("button", null, "mgr-boss-btn", () => switchTab("work"));
  bossKeyBtn.type = "button";
  bossKeyBtn.append(
    el("strong", "ACT WORKING"),
    el("span", "Switch tab (Shift / Tab)")
  );
  controlsRow.append(dpad, bossKeyBtn);
  snakePane.append(controlsRow);
  root.append(snakePane);

  // ===== View 2: Fake Work Disguise (locked to exact same size as Snake!) =====
  const workPane = el("div", null, "mgr-pane mgr-work-pane");
  workPane.hidden = true;

  const workScreen = el("div", null, `mgr-work-screen is-${opts.disguise}`);
  const workToolbar = el("div", null, "work-toolbar");
  const formulaText = el("code", "=SUM(B2:C9)*1.08", "work-formula");
  const busyBadge = el("span", "Click or type to look busy", "work-busy");
  workToolbar.append(
    el("span", disguise.tab, "work-filename"),
    opts.disguise === "sheet" ? formulaText : busyBadge
  );
  if (opts.disguise === "sheet") workToolbar.append(busyBadge);
  workScreen.append(workToolbar);

  const workScroll = el("div", null, "mgr-work-scroll");
  const sheetCells = [];
  const codeLines = [];
  const mailEls = [];

  if (opts.disguise === "sheet") {
    const table = el("table", null, "work-sheet");
    const thead = el("thead");
    const hr = el("tr");
    ["", "Unit", "Plan (₹)", "Actual (₹)", "Variance", "Status"].forEach((h) => hr.append(el("th", h)));
    thead.append(hr);
    const tbody = el("tbody");
    SHEET_ROWS.forEach((rowVals, rIdx) => {
      const tr = el("tr");
      tr.append(el("td", String(rIdx + 1), "row-num"));
      rowVals.forEach((cellVal, cIdx) => {
        const td = el("td", cellVal, cIdx === 3 ? (cellVal.startsWith("+") ? "pos" : "neg") : "");
        td.addEventListener("click", actBusy);
        if (cIdx < 4) sheetCells.push(td);
        tr.append(td);
      });
      tbody.append(tr);
    });
    table.append(thead, tbody);
    workScroll.append(table);
  } else if (opts.disguise === "code") {
    const codeBox = el("div", null, "work-code");
    CODE_SNIPPETS.forEach((line, idx) => {
      const row = el("div", null, "code-line");
      row.append(el("span", String(idx + 1).padStart(2, "0"), "ln"), el("code", line));
      row.addEventListener("click", actBusy);
      codeLines.push(row);
      codeBox.append(row);
    });
    workScroll.append(codeBox);
  } else {
    const mailBox = el("div", null, "work-mail");
    mailBox.append(
      el("div", "To: leadership-sync@company.internal", "mail-meta"),
      el("div", "Subject: Re: Sprint Sync & Q4 Variance", "mail-meta")
    );
    const body = el("div", null, "mail-body");
    MAIL_LINES.forEach((line) => {
      const p = el("p", line || "\u00a0", "mail-line");
      p.addEventListener("click", actBusy);
      mailEls.push(p);
      body.append(p);
    });
    mailBox.append(body);
    workScroll.append(mailBox);
  }

  workScreen.append(workScroll);
  workPane.append(workScreen);

  const workFooter = el("div", null, "mgr-work-footer");
  const returnSnakeBtn = el("button", null, "mgr-return-btn", () => switchTab("snake"));
  returnSnakeBtn.type = "button";
  returnSnakeBtn.append(
    el("strong", "BACK TO SNAKE.EXE"),
    el("span", "Switch tab (Shift / Tab)")
  );
  workFooter.append(returnSnakeBtn);
  workPane.append(workFooter);
  root.append(workPane);

  container.append(root);

  function highlightSheetCell() {
    sheetCells.forEach((c, i) => c.classList.toggle("active-cell", i === activeCellIdx));
  }
  function renderCodeCursor() {
    codeLines.forEach((l, i) => l.classList.toggle("active-line", i === typedCodeLen));
  }
  function renderMailCursor() {
    mailEls.forEach((l, i) => l.classList.toggle("active-line", i === typedMailLen));
  }

  function applyTabUI() {
    const onSnake = tab === "snake";
    snakeTabBtn.classList.toggle("on", onSnake);
    workTabBtn.classList.toggle("on", !onSnake);
    snakePane.hidden = !onSnake;
    workPane.hidden = onSnake;
    if (!onSnake) {
      if (opts.disguise === "sheet") highlightSheetCell();
      else if (opts.disguise === "code") renderCodeCursor();
      else renderMailCursor();
    }
  }

  function updateHud() {
    scoreEl.textContent = `Score: ${score}`;
    bestEl.textContent = `Best: ${best}`;
    escEl.textContent = `Escapes: ${escapes}`;
    spdEl.textContent = `Speed: ${(baseStepMs / currentStepMs()).toFixed(1)}x`;
    lenEl.textContent = `Length: ${snake.length}`;
  }

  let lastMgrArt = "away";
  function updateManagerBar(progress = 0) {
    mgrBar.className = `mgr-strip ${mgrState}`;
    mgrFill.style.width = `${Math.round(progress * 100)}%`;

    if (lastMgrArt !== mgrState) {
      lastMgrArt = mgrState;
      mgrAvatar.src = activeArt[mgrState] || activeArt.away;
    }

    if (mgrState === "away") {
      mgrHeading.textContent = "Manager: Away — Safe to play";
      mgrSub.textContent = mgrLine;
    } else if (mgrState === "approaching") {
      mgrHeading.textContent = tab === "snake" ? "FOOTSTEPS! Press Shift / Tab NOW!" : "Footsteps approaching — stay working!";
      mgrSub.textContent = "Manager is walking toward your desk…";
    } else {
      mgrHeading.textContent = tab === "snake" ? "WATCHING! HIDE SNAKE!" : "WATCHING — Acting busy…";
      mgrSub.textContent = tab === "snake" ? "Switch tab immediately!" : "Keep clicking or typing until they leave.";
    }

    if (toastText && performance.now() < toastUntil) {
      toastEl.textContent = toastText;
      toastEl.hidden = false;
    } else {
      toastEl.hidden = true;
    }
  }

  function showOverlay() {
    overlay.hidden = false;
    ovImg.hidden = failReason !== "caught";
    ovBadge.textContent = failReason === "caught" ? "Busted!" : "Game Over";
    ovTitle.textContent = failReason === "caught" ? "Caught by the Manager!" : "Bit Your Own Tail!";
    ovQuote.textContent = failQuote;
    ovStats.textContent = "";
    [
      ["Score", String(score)],
      ["Best", newBest ? `${best} (NEW!)` : String(best)],
      ["Escapes", String(escapes)],
      ["Length", String(snake.length)]
    ].forEach(([lbl, val]) => {
      const box = el("div", null, "ov-stat");
      box.append(el("span", lbl, "ov-stat-label"), el("strong", val, "ov-stat-val"));
      ovStats.append(box);
    });
  }

  function drawSnake() {
    if (!ctx2d) return;
    const w = canvas.width;
    const h = canvas.height;
    const cw = w / COLS;
    const ch = h / ROWS;

    // Subtle desk-monitor background
    ctx2d.fillStyle = "#142232";
    ctx2d.fillRect(0, 0, w, h);

    // Subtle dotted grid
    ctx2d.fillStyle = "rgba(242, 230, 204, 0.06)";
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        ctx2d.fillRect(x * cw + cw / 2 - 1, y * ch + ch / 2 - 1, 2, 2);
      }
    }

    // Food pellet (regular apple, golden bonus, or coffee cup power-up)
    const fx = food.x * cw + cw / 2;
    const fy = food.y * ch + ch / 2;
    if (food.coffee) {
      ctx2d.beginPath();
      ctx2d.arc(fx, fy, Math.min(cw, ch) * 0.42, 0, Math.PI * 2);
      ctx2d.fillStyle = "#F2E7D3";
      ctx2d.fill();
      ctx2d.strokeStyle = "#F69176";
      ctx2d.lineWidth = 2.5;
      ctx2d.stroke();
      ctx2d.font = `${Math.round(Math.min(cw, ch) * 0.56)}px sans-serif`;
      ctx2d.textAlign = "center";
      ctx2d.textBaseline = "middle";
      ctx2d.fillText("☕", fx, fy + 1);
    } else {
      ctx2d.beginPath();
      ctx2d.arc(fx, fy, Math.min(cw, ch) * (food.bonus ? 0.36 : 0.3), 0, Math.PI * 2);
      ctx2d.fillStyle = food.bonus ? "#f0c259" : "#F69176";
      ctx2d.fill();
      if (food.bonus) {
        ctx2d.strokeStyle = "#fff1c7";
        ctx2d.lineWidth = 2;
        ctx2d.stroke();
      }
    }

    // Snake segments using selected skin
    for (let i = snake.length - 1; i >= 0; i--) {
      const seg = snake[i];
      const pad = i === 0 ? 2 : 3;
      const rx = seg.x * cw + pad;
      const ry = seg.y * ch + pad;
      const rw = cw - pad * 2;
      const rh = ch - pad * 2;
      ctx2d.fillStyle = i === 0 ? skinCfg.head : `rgba(${skinCfg.body}, ${Math.max(0.42, 0.95 - i * 0.015)})`;
      ctx2d.beginPath();
      ctx2d.roundRect(rx, ry, rw, rh, 6);
      ctx2d.fill();

      // Eyes on head
      if (i === 0) {
        ctx2d.fillStyle = skinCfg.eye;
        const cx = seg.x * cw + cw / 2;
        const cy = seg.y * ch + ch / 2;
        const ox = dir.x * 5;
        const oy = dir.y * 5;
        const px = -dir.y * 5;
        const py = dir.x * 5;
        ctx2d.beginPath();
        ctx2d.arc(cx + ox + px, cy + oy + py, 2.7, 0, Math.PI * 2);
        ctx2d.arc(cx + ox - px, cy + oy - py, 2.7, 0, Math.PI * 2);
        ctx2d.fill();
      }
    }

    // Red vignette border flash if manager is watching while on Snake tab
    if (mgrState === "watching" && tab === "snake") {
      ctx2d.strokeStyle = "rgba(201, 42, 62, 0.9)";
      ctx2d.lineWidth = 10;
      ctx2d.strokeRect(5, 5, w - 10, h - 10);
    } else if (mgrState === "approaching" && tab === "snake") {
      ctx2d.strokeStyle = "rgba(212, 162, 76, 0.7)";
      ctx2d.lineWidth = 6;
      ctx2d.strokeRect(3, 3, w - 6, h - 6);
    }
  }

  // Swipe gestures on canvas
  let touchStart = null;
  function onTouchStart(e) {
    const t = e.touches[0];
    if (t) touchStart = { x: t.clientX, y: t.clientY };
  }
  function onTouchEnd(e) {
    if (!touchStart || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - touchStart.x;
    const dy = e.changedTouches[0].clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) < 18 && Math.abs(dy) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) queueDir(dx > 0 ? 1 : -1, 0);
    else queueDir(0, dy > 0 ? 1 : -1);
  }
  canvas.addEventListener("touchstart", onTouchStart, { passive: true });
  canvas.addEventListener("touchend", onTouchEnd, { passive: true });

  // Keyboard controls
  function onKeyDown(e) {
    if (disposed) return;
    const k = e.key;

    if (k === "Tab" || k === "Shift" || k === " ") {
      if (mode === "gameover" && k === " ") {
        e.preventDefault();
        resetMatch();
        return;
      }
      if (mode === "playing") {
        e.preventDefault();
        if (!e.repeat) switchTab(null, true);
        return;
      }
    }

    if (mode === "gameover" && k === "Enter") {
      e.preventDefault();
      resetMatch();
      return;
    }

    if (tab === "snake") {
      if (k === "ArrowUp" || k === "w" || k === "W") {
        e.preventDefault();
        queueDir(0, -1);
      } else if (k === "ArrowDown" || k === "s" || k === "S") {
        e.preventDefault();
        queueDir(0, 1);
      } else if (k === "ArrowLeft" || k === "a" || k === "A") {
        e.preventDefault();
        queueDir(-1, 0);
      } else if (k === "ArrowRight" || k === "d" || k === "D") {
        e.preventDefault();
        queueDir(1, 0);
      }
    } else if (mode === "playing" && k.length === 1) {
      actBusy();
    }
  }

  window.addEventListener("keydown", onKeyDown);

  activeCleanup = () => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    canvas.removeEventListener("touchstart", onTouchStart);
    canvas.removeEventListener("touchend", onTouchEnd);
  };

  resetMatch();
  rafId = requestAnimationFrame(loop);
}
