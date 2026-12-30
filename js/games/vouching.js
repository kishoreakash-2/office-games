import { el, imgEl, optionChips, shuffle, pickRandom, storageGet, storageSet, formatClock, copyText } from "../utils.js";
import { playSfx } from "../sound.js";
import { getDailySeed, seededRandom, seededShuffle, todayKey, recordGamePlay, recordGameResult, recordDailyComplete, isDailyComplete } from "../stats.js";

const VOUCHING_ART = "./assets/vouching_card.svg";
const BEST_KEY = "fgVouchingBest";

export const meta = {
  id: "vouching",
  name: "Vouching",
  tag: "Solo Audit · Daily",
  shortDesc: "Cross-check paper vouchers against the ledger register by date, vendor name, and ₹ amount!",
  cover: VOUCHING_ART,
  minPlayers: 1,
  maxPlayers: 1,
  solo: true,
  accent: "#d4a24c",
  icon: `<path d="M6 3h9l4 4v14H6z"/><path d="M15 3v4h4"/><path d="m9 14 2 2 4-4"/><path d="M9 9h4"/>`,
  rules: [
    "Compare each paper voucher's Date, Name, and ₹ Amount against the Ledger list.",
    "Optionally tap the matching Ledger row to link it for a +50 linking bonus.",
    "Stamp each voucher: Match ✓, Amount Diff ₹, Date Diff, or Not in List ✗.",
    "Daily Audit gives everyone the exact same ledger every day — compare scores with your squad!",
    "Shortcuts: ← / → switch vouchers, 1 / 2 / 3 / 4 apply stamps, Enter submits the audit."
  ],
  defaultOptions: {
    mode: "daily",
    level: "article",
    timer: "timed"
  }
};

const LEVELS = {
  junior: { label: "Junior", count: 6, seconds: 120, bonusMax: 150 },
  article: { label: "Article", count: 8, seconds: 150, bonusMax: 250 },
  partner: { label: "Partner", count: 10, seconds: 135, bonusMax: 350 }
};

const VENDORS = [
  { name: "Sri Murugan Stationery", note: "A4 rims & ledger books" },
  { name: "Ananda Bhavan Catering", note: "Client lunch bill" },
  { name: "FastTrack Cab Services", note: "Airport drop receipt" },
  { name: "Filter Coffee Co.", note: "Pantry coffee powder" },
  { name: "Madras Printers", note: "Audit report binding" },
  { name: "Metro Express Courier", note: "Signed agreement dispatch" },
  { name: "CloudNine Hosting", note: "Monthly server invoice" },
  { name: "Velu Travels", note: "Site visit auto/taxi" },
  { name: "Shree Power Backup", note: "UPS battery servicing" },
  { name: "City Water Supply", note: "20L water cans refill" },
  { name: "Kaveri Office Care", note: "Housekeeping supplies" },
  { name: "BrightLine Broadband", note: "Office fiber internet" },
  { name: "Nilgiris Bakery", note: "Team sync snacks" },
  { name: "Royal Lock & Key", note: "Cabin drawer locks" },
  { name: "Delta IT Peripherals", note: "Wireless mouse & HDMI" },
  { name: "SouthStar Logistics", note: "Branch parcel freight" }
];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const VERDICTS = [
  { id: "match", label: "Match ✓", stamp: "VERIFIED", tone: "good", key: "1", desc: "Date, name & amount match" },
  { id: "amount_mismatch", label: "Amount Diff ₹", stamp: "AMT DIFF", tone: "gold", key: "2", desc: "Date & name match, amount differs" },
  { id: "date_mismatch", label: "Date Diff", stamp: "DATE DIFF", tone: "info", key: "3", desc: "Name matches, date differs" },
  { id: "missing", label: "Not in List ✗", stamp: "NOT IN LIST", tone: "danger", key: "4", desc: "No entry for this voucher" }
];

const VERDICT_MAP = Object.fromEntries(VERDICTS.map((v) => [v.id, v]));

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
      "Challenge",
      [
        { value: "daily", label: isDailyComplete("vouching") ? "Daily Audit ✓" : "Daily Audit 🔥" },
        { value: "random", label: "Practice Batch" }
      ],
      opts.mode || "daily",
      (v) => onChange({ mode: v })
    ),
    optionChips(
      "Difficulty",
      [
        { value: "junior", label: "Junior (6)" },
        { value: "article", label: "Article (8)" },
        { value: "partner", label: "Partner (10)" }
      ],
      opts.level || "article",
      (v) => onChange({ level: v })
    ),
    optionChips(
      "Timer",
      [
        { value: "timed", label: "Timed" },
        { value: "relaxed", label: "Relaxed" }
      ],
      opts.timer || "timed",
      (v) => onChange({ timer: v })
    )
  );
  return wrap;
}

export function formatINR(amount) {
  return "₹" + Number(amount || 0).toLocaleString("en-IN");
}

function formatDate(dayOfApril, monthIdx = 3, year = 2026) {
  const d = new Date(Date.UTC(year, monthIdx, dayOfApril));
  const dd = String(d.getUTCDate()).padStart(2, "0");
  return `${dd} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function makeWrongAmount(amount, level, rng = Math.random) {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  const str = String(amount);
  if (level !== "junior" && str.length >= 3) {
    const chars = str.split("");
    const idx = chars.length - 3;
    if (chars[idx] !== chars[idx + 1]) {
      const swapped = chars.slice();
      [swapped[idx], swapped[idx + 1]] = [swapped[idx + 1], swapped[idx]];
      const cand = Number(swapped.join(""));
      if (cand > 0 && cand !== amount) return cand;
    }
  }
  const deltas =
    level === "junior"
      ? [200, -200, 500, -500, 1000]
      : level === "article"
        ? [100, -100, 250, -250, 90, -90, 450]
        : [10, -10, 50, -50, 90, -90, 180, -180];
  const res = amount + pick(deltas);
  return res > 0 && res !== amount ? res : amount + 100;
}

function makeAmount(level, rng = Math.random) {
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  if (level === "junior") return (Math.floor(rng() * 18) + 3) * 250;
  if (level === "article") return (Math.floor(rng() * 45) + 8) * 100 + pick([0, 20, 40, 50, 60, 80]);
  return (Math.floor(rng() * 80) + 12) * 100 + pick([15, 25, 35, 45, 55, 75, 85, 95]);
}

export function generateAuditBatch(level = "article", mode = "random") {
  const cfg = LEVELS[level] || LEVELS.article;
  const n = cfg.count;
  const isDaily = mode === "daily";
  const rng = isDaily ? seededRandom(getDailySeed(`vouching:${level}`, todayKey())) : Math.random;
  const shuf = (arr) => (isDaily ? seededShuffle(arr, rng) : shuffle(arr));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  const chosen = shuf(VENDORS);
  const ledgerVendors = chosen.slice(0, n);
  const extraVendors = chosen.slice(n);

  const monthIdx = pick([0, 1, 2, 3, 6, 7, 8, 9, 10]);
  const dayPool = shuf(Array.from({ length: 24 }, (_, i) => i + 2)).slice(0, n).sort((a, b) => a - b);

  const ledger = ledgerVendors.map((v, i) => ({
    id: `L${i + 1}`,
    ref: `LED-${String(i + 1).padStart(2, "0")}`,
    day: dayPool[i],
    date: formatDate(dayPool[i], monthIdx, 2026),
    name: v.name,
    note: v.note,
    amount: makeAmount(level, rng)
  }));

  const missingCount = Math.min(extraVendors.length, Math.max(1, Math.floor(n / 4)));
  const amtDiffCount = Math.max(1, Math.floor(n / 4));
  const dateDiffCount = Math.max(1, Math.floor(n / 4));
  const matchCount = Math.max(1, n - missingCount - amtDiffCount - dateDiffCount);

  const verdicts = shuf([
    ...Array(matchCount).fill("match"),
    ...Array(amtDiffCount).fill("amount_mismatch"),
    ...Array(dateDiffCount).fill("date_mismatch"),
    ...Array(missingCount).fill("missing")
  ]);

  const ledgerOrder = shuf(ledger.slice());
  let ledgerPtr = 0;
  let extraPtr = 0;

  const vouchers = verdicts.map((truth, idx) => {
    const num = `VCH-${101 + idx}`;
    if (truth === "missing") {
      const ev = extraVendors[extraPtr++ % extraVendors.length];
      const day = pick(dayPool);
      return {
        id: `V${idx + 1}`,
        num,
        date: formatDate(day, monthIdx, 2026),
        name: ev.name,
        note: ev.note,
        amount: makeAmount(level, rng),
        truth,
        ledgerId: null,
        reason: "No matching entry found in the ledger list."
      };
    }

    const row = ledgerOrder[ledgerPtr++];
    if (truth === "match") {
      return {
        id: `V${idx + 1}`,
        num,
        date: row.date,
        name: row.name,
        note: row.note,
        amount: row.amount,
        truth,
        ledgerId: row.id,
        reason: `Exact match with ${row.ref} (${row.date}, ${formatINR(row.amount)}).`
      };
    }

    if (truth === "amount_mismatch") {
      const wrongAmt = makeWrongAmount(row.amount, level, rng);
      return {
        id: `V${idx + 1}`,
        num,
        date: row.date,
        name: row.name,
        note: row.note,
        amount: wrongAmt,
        truth,
        ledgerId: row.id,
        reason: `${row.ref} has ${formatINR(row.amount)}, but voucher shows ${formatINR(wrongAmt)}.`
      };
    }

    const offset = pick([-4, -3, -2, -1, 1, 2, 3, 4]);
    let altDay = row.day + offset;
    if (altDay < 1) altDay = row.day + Math.abs(offset);
    if (altDay > 28) altDay = row.day - Math.abs(offset);
    if (altDay === row.day) altDay = row.day === 1 ? 2 : row.day - 1;
    const altDate = formatDate(altDay, monthIdx, 2026);
    return {
      id: `V${idx + 1}`,
      num,
      date: altDate,
      name: row.name,
      note: row.note,
      amount: row.amount,
      truth,
      ledgerId: row.id,
      reason: `${row.ref} is dated ${row.date}, but voucher is dated ${altDate}.`
    };
  });

  return {
    level,
    mode,
    ledger,
    vouchers: shuf(vouchers)
  };
}

export function gradeAudit(batch, marks, links, timeLeftSec, totalSec, timed) {
  let correct = 0;
  let linkBonus = 0;
  let score = 0;

  const breakdown = batch.vouchers.map((v) => {
    const picked = marks[v.id] || null;
    const linked = links[v.id] || null;
    const isRight = picked === v.truth;
    const gotLink = isRight && v.ledgerId && linked === v.ledgerId;
    if (isRight) {
      correct += 1;
      score += 100;
    }
    if (gotLink) {
      linkBonus += 50;
      score += 50;
    }
    return {
      voucher: v,
      picked,
      linked,
      isRight,
      gotLink
    };
  });

  let speedBonus = 0;
  if (timed && correct > 0 && timeLeftSec > 0 && totalSec > 0) {
    const maxBonus = (LEVELS[batch.level] || LEVELS.article).bonusMax;
    const acc = correct / batch.vouchers.length;
    speedBonus = Math.round((timeLeftSec / totalSec) * maxBonus * acc);
    score += speedBonus;
  }

  const pct = Math.round((correct / batch.vouchers.length) * 100);
  const grade =
    pct === 100
      ? "Partner Material"
      : pct >= 80
        ? "Senior Auditor"
        : pct >= 60
          ? "Article in Training"
          : "Please Re-vouch!";

  return {
    total: batch.vouchers.length,
    correct,
    pct,
    linkBonus,
    speedBonus,
    score,
    grade,
    breakdown
  };
}

function loadBest() {
  const n = Number(storageGet(BEST_KEY, "0"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function saveBest(val) {
  storageSet(BEST_KEY, String(Math.floor(val)));
}

export function renderSolo(container, rawOpts, onExit) {
  cleanup();

  const opts = { ...meta.defaultOptions, ...(rawOpts || {}) };
  const levelCfg = LEVELS[opts.level] || LEVELS.article;
  const timed = (opts.timer || "timed") === "timed";

  const mode = opts.mode || "daily";
  const isDaily = mode === "daily";
  let batch = generateAuditBatch(opts.level, mode);
  let activeIdx = 0;
  let marks = {}; // { [voucherId]: verdictId }
  let links = {}; // { [voucherId]: ledgerId }
  let phase = "play"; // "play" | "result"
  let timeLeft = levelCfg.seconds;
  let timerHandle = null;
  let best = loadBest();
  let newBest = false;
  let disposed = false;

  const stopTimer = () => {
    if (timerHandle) {
      clearInterval(timerHandle);
      timerHandle = null;
    }
  };

  function submitAudit() {
    if (phase === "result") return;
    stopTimer();
    phase = "result";
    const result = gradeAudit(batch, marks, links, timeLeft, levelCfg.seconds, timed);
    if (result.score > best) {
      best = result.score;
      newBest = true;
      saveBest(best);
    } else {
      newBest = false;
    }
    playSfx(result.pct >= 80 ? "win" : "turn");
    recordGamePlay("vouching");
    recordGameResult("vouching", { won: result.pct >= 80, score: result.score });
    if (isDaily) recordDailyComplete("vouching");
    paint();
    window.scrollTo(0, 0);
  }

  function startNewBatch() {
    stopTimer();
    batch = generateAuditBatch(opts.level, "random");
    activeIdx = 0;
    marks = {};
    links = {};
    phase = "play";
    timeLeft = levelCfg.seconds;
    newBest = false;
    paint();
    startTimerIfNeeded();
  }

  function startTimerIfNeeded() {
    stopTimer();
    if (!timed || phase !== "play") return;
    timerHandle = setInterval(() => {
      if (disposed || phase !== "play") {
        stopTimer();
        return;
      }
      timeLeft = Math.max(0, timeLeft - 1);
      const clock = document.getElementById("vch-clock");
      if (clock) {
        clock.textContent = formatClock(timeLeft);
        clock.classList.toggle("urgent", timeLeft <= 20);
      }
      if (timeLeft <= 0) {
        submitAudit();
      }
    }, 1000);
  }

  function applyMark(verdictId) {
    if (phase !== "play") return;
    const v = batch.vouchers[activeIdx];
    marks[v.id] = verdictId;
    if (verdictId === "missing") delete links[v.id];

    // Auto-advance to next unmarked voucher for snappy audit feel
    const nextUnmarked = batch.vouchers.findIndex((item, idx) => idx > activeIdx && !marks[item.id]);
    const anyUnmarked = batch.vouchers.findIndex((item) => !marks[item.id]);
    if (nextUnmarked !== -1) activeIdx = nextUnmarked;
    else if (anyUnmarked !== -1) activeIdx = anyUnmarked;
    paint();
  }

  function onKeyDown(e) {
    if (disposed || phase !== "play") return;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + batch.vouchers.length) % batch.vouchers.length;
      paint();
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % batch.vouchers.length;
      paint();
    } else if (e.key === "1") {
      applyMark("match");
    } else if (e.key === "2") {
      applyMark("amount_mismatch");
    } else if (e.key === "3") {
      applyMark("date_mismatch");
    } else if (e.key === "4") {
      applyMark("missing");
    } else if (e.key === "Enter" && Object.keys(marks).length === batch.vouchers.length) {
      e.preventDefault();
      submitAudit();
    }
  }

  window.addEventListener("keydown", onKeyDown);

  function paint() {
    container.textContent = "";
    const root = el("div", null, "vch-game");

    // Top bar
    const topBar = el("div", null, "mgr-topbar");
    const titleGroup = el("div", null, "mgr-brand");
    titleGroup.append(
      el("strong", "Vouching", "mgr-title"),
      el("span", `${levelCfg.label} Audit · ${batch.vouchers.length} vouchers`, "mgr-sub")
    );
    const exitBtn = el("button", "Back to Games", "tb-btn", () => {
      cleanup();
      if (onExit) onExit();
    });
    exitBtn.type = "button";
    topBar.append(titleGroup, exitBtn);
    root.append(topBar);

    if (phase === "result") {
      const res = gradeAudit(batch, marks, links, timeLeft, levelCfg.seconds, timed);

      const summary = el("section", null, "surface vch-result-card");
      const hero = el("div", null, "vch-result-hero");
      hero.append(
        imgEl(VOUCHING_ART, "Audit Report", "vch-result-art"),
        el("div", null, "vch-result-copy")
      );
      hero.lastChild.append(
        el("span", "Audit Complete", "phase-tag"),
        el("h2", res.grade),
        el("p", `${res.correct} of ${res.total} vouchers vouched accurately (${res.pct}%).`, "note")
      );
      summary.append(hero);

      const stats = el("div", null, "mgr-ov-stats vch-stats");
      [
        ["Score", String(res.score)],
        ["Best", newBest ? `${best} (NEW!)` : String(best)],
        ["Link Bonus", `+${res.linkBonus}`],
        [timed ? "Speed Bonus" : "Mode", timed ? `+${res.speedBonus}` : "Relaxed"]
      ].forEach(([lbl, val]) => {
        const box = el("div", null, "ov-stat");
        box.append(el("span", lbl, "ov-stat-label"), el("strong", val, "ov-stat-val"));
        stats.append(box);
      });
      summary.append(stats);
      root.append(summary);

      root.append(el("h3", "Reconciliation Report", "section-head"));
      const recList = el("div", null, "vch-rec-list");
      res.breakdown.forEach(({ voucher, picked, isRight, gotLink }) => {
        const actual = VERDICT_MAP[voucher.truth];
        const chosen = picked ? VERDICT_MAP[picked] : null;
        const row = el("div", null, "vch-rec-row " + (isRight ? "ok" : "bad"));
        const top = el("div", null, "vch-rec-top");
        top.append(
          el("strong", `${voucher.num} · ${voucher.name}`),
          el("span", isRight ? (gotLink ? "✓ +150" : "✓ +100") : "✗ +0", "badge " + (isRight ? "badge-good" : "badge-danger"))
        );
        const sub = el("div", `${voucher.date} · ${formatINR(voucher.amount)}`, "vch-rec-meta");
        const verdictLine = el(
          "div",
          `Your mark: ${chosen ? chosen.label : "Unmarked"}  ·  Actual: ${actual.label}`,
          "vch-rec-verdict"
        );
        const reason = el("div", voucher.reason, "vch-rec-reason");
        row.append(top, sub, verdictLine, reason);
        recList.append(row);
      });
      root.append(recList);

      const actRow = el("div", null, "share-row share-row-3 vch-end-actions");
      const shareBtn = el("button", "Share Score", "btn ghost", async () => {
        const tag = isDaily ? `Daily Audit ${todayKey()}` : `Practice (${levelCfg.label})`;
        await copyText(`🧾 Vouching ${tag}\nScore: ${res.score} (${res.pct}% · ${res.grade})\nhttps://kishoreakash-2.github.io/office-games/`);
        shareBtn.textContent = "Copied!";
        setTimeout(() => { shareBtn.textContent = "Share Score"; }, 1600);
      });
      shareBtn.type = "button";
      const retryBtn = el("button", "New Batch", "btn go", startNewBatch);
      retryBtn.type = "button";
      const backBtn = el("button", "Back", "btn ghost", () => {
        cleanup();
        if (onExit) onExit();
      });
      backBtn.type = "button";
      actRow.append(retryBtn, shareBtn, backBtn);
      root.append(actRow);
      container.append(root);
      return;
    }

    // Play Phase HUD
    const markedCount = Object.keys(marks).length;
    const hud = el("div", null, "mgr-hud vch-hud");
    hud.append(
      el("span", `Marked: ${markedCount}/${batch.vouchers.length}`, "mgr-hud-item"),
      el("span", `Best: ${best}`, "mgr-hud-item gold")
    );
    const clockSpan = el("span", timed ? formatClock(timeLeft) : "Relaxed", "mgr-hud-item vch-clock" + (timed && timeLeft <= 20 ? " urgent" : ""));
    clockSpan.id = "vch-clock";
    hud.append(clockSpan);
    root.append(hud);

    // Voucher progress pills
    const pills = el("div", null, "vch-pills");
    batch.vouchers.forEach((v, idx) => {
      const m = marks[v.id];
      const cls = "vch-pill" + (idx === activeIdx ? " cur" : "") + (m ? ` done-${VERDICT_MAP[m].tone}` : "");
      const btn = el("button", String(idx + 1), cls, () => {
        activeIdx = idx;
        paint();
      });
      btn.type = "button";
      btn.setAttribute("aria-label", `Voucher ${idx + 1}`);
      pills.append(btn);
    });
    root.append(pills);

    // Two-column desktop Audit Desk
    const desk = el("div", null, "vch-desk");

    // Left/Top: Paper Voucher Flashcard
    const v = batch.vouchers[activeIdx];
    const currentMark = marks[v.id];
    const currentLink = links[v.id];
    const linkedRow = currentLink ? batch.ledger.find((r) => r.id === currentLink) : null;

    const vCol = el("section", null, "vch-voucher-col");
    const slip = el("div", null, "vch-slip");
    const slipHead = el("div", null, "vch-slip-head");
    slipHead.append(
      el("span", "PAYMENT VOUCHER", "vch-slip-kicker"),
      el("span", v.num, "vch-slip-num")
    );
    slip.append(slipHead);

    const fields = el("div", null, "vch-slip-fields");
    [
      ["Date", v.date],
      ["Paid To", v.name],
      ["Particulars", v.note],
      ["Amount", formatINR(v.amount)]
    ].forEach(([lbl, val], i) => {
      const f = el("div", null, "vch-field" + (i === 3 ? " amount" : ""));
      f.append(el("span", lbl, "vch-field-label"), el("strong", val, "vch-field-val"));
      fields.append(f);
    });
    slip.append(fields);

    if (currentMark) {
      const vd = VERDICT_MAP[currentMark];
      slip.append(el("div", vd.stamp, `vch-stamp tone-${vd.tone}`));
    }

    // Nav inside voucher column
    const navRow = el("div", null, "vch-nav");
    const prevBtn = el("button", "← Prev", "btn ghost", () => {
      activeIdx = (activeIdx - 1 + batch.vouchers.length) % batch.vouchers.length;
      paint();
    });
    prevBtn.type = "button";
    const counter = el("span", `${activeIdx + 1} / ${batch.vouchers.length}`, "vch-counter");
    const nextBtn = el("button", "Next →", "btn ghost", () => {
      activeIdx = (activeIdx + 1) % batch.vouchers.length;
      paint();
    });
    nextBtn.type = "button";
    navRow.append(prevBtn, counter, nextBtn);

    // Linked ledger indicator (no spoiler — just shows what row you selected)
    const linkInfo = el(
      "p",
      linkedRow
        ? `Linked row: ${linkedRow.ref} (${linkedRow.date} · ${linkedRow.name})`
        : "Optional: tap a row in the Ledger List to link it (+50 bonus).",
      "note vch-link-note"
    );

    // 4 Rubber Stamp Buttons
    const stampGrid = el("div", null, "vch-stamp-grid");
    VERDICTS.forEach((vd) => {
      const btn = el(
        "button",
        null,
        `vch-mark-btn tone-${vd.tone}` + (currentMark === vd.id ? " on" : ""),
        () => applyMark(vd.id)
      );
      btn.type = "button";
      btn.append(
        el("strong", `${vd.label}`, "vch-mark-label"),
        el("span", vd.desc, "vch-mark-desc")
      );
      stampGrid.append(btn);
    });

    const submitBtn = el(
      "button",
      markedCount === batch.vouchers.length
        ? "Submit Audit Report"
        : `Submit Audit (${markedCount}/${batch.vouchers.length} marked)`,
      "btn go vch-submit",
      () => {
        if (markedCount < batch.vouchers.length) {
          if (!window.confirm(`${batch.vouchers.length - markedCount} voucher(s) are unmarked. Submit anyway?`)) return;
        }
        submitAudit();
      }
    );
    submitBtn.type = "button";

    vCol.append(slip, navRow, linkInfo, stampGrid, submitBtn);

    // Right/Bottom: Official Ledger List
    const lCol = el("section", null, "vch-ledger-col");
    const lHead = el("div", null, "vch-ledger-head");
    lHead.append(
      el("h3", "Ledger List (Books)", "vch-ledger-title"),
      el("span", `${batch.ledger.length} entries`, "section-meta")
    );
    lCol.append(lHead);

    const tableWrap = el("div", null, "vch-table-wrap");
    const table = el("table", null, "vch-table");
    const thead = el("thead");
    const hr = el("tr");
    ["Ref", "Date", "Name", "Amount", "Mark"].forEach((h) => hr.append(el("th", h)));
    thead.append(hr);
    const tbody = el("tbody");

    batch.ledger.forEach((row) => {
      const linkedHere = currentLink === row.id;
      const markedBy = batch.vouchers.find((item) => links[item.id] === row.id && marks[item.id]);
      const tr = el("tr", null, "vch-row" + (linkedHere ? " linked" : ""));
      tr.addEventListener("click", () => {
        if (links[v.id] === row.id) delete links[v.id];
        else links[v.id] = row.id;
        paint();
      });

      const statusCell = el("td", null, "vch-status-cell");
      if (markedBy) {
        const vd = VERDICT_MAP[marks[markedBy.id]];
        statusCell.append(el("span", markedBy.num.replace("VCH-", "#"), `badge badge-${vd.tone === "info" ? "soft" : vd.tone}`));
      } else if (linkedHere) {
        statusCell.append(el("span", "Linked", "badge badge-gold"));
      } else {
        statusCell.append(el("span", "—", "muted-dash"));
      }

      tr.append(
        el("td", row.ref.replace("LED-", ""), "vch-ref"),
        el("td", row.date.replace(" 2026", ""), "vch-date"),
        el("td", row.name, "vch-name"),
        el("td", formatINR(row.amount), "vch-amt"),
        statusCell
      );
      tbody.append(tr);
    });
    table.append(thead, tbody);
    tableWrap.append(table);
    lCol.append(tableWrap);

    desk.append(vCol, lCol);
    root.append(desk);
    container.append(root);
  }

  activeCleanup = () => {
    disposed = true;
    stopTimer();
    window.removeEventListener("keydown", onKeyDown);
  };

  paint();
  startTimerIfNeeded();
}
