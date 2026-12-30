import { el, imgEl, pickRandom, optionChips, leaderboard, formatClock } from "../utils.js";

const NPAT_ART = "./assets/npat_card.svg";

export const meta = {
  id: "npat",
  name: "Name Place Animal Thing",
  tag: "Classic Word Race",
  shortDesc: "Get a random letter and race to fill all 4 blanks before someone shouts STOP!",
  cover: NPAT_ART,
  minPlayers: 2,
  maxPlayers: 15,
  accent: "#3d9b76",
  icon: `<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 9h8M8 13h8M8 17h5"/>`,
  rules: [
    "A random letter is picked each round (no repeats).",
    "Everyone races to enter a Name, Place, Animal, and Thing starting with that letter.",
    "The first player to finish all 4 valid answers hits STOP! Everyone else gets a short countdown.",
    "Unique valid word = 10 pts · Shared word = 5 pts · Blank or wrong letter = 0 pts.",
    "Host can tap any answer during scoring to mark it invalid."
  ],
  defaultOptions: {
    totalRounds: 5,
    countdownSec: 15,
    customCats: ""
  }
};

const LETTERS = "ABCDEFGHIJKLMNOPRSTUVWY".split("");
const CATS = [
  { key: "name", label: "Name", placeholder: "e.g. Karthik, Priya" },
  { key: "place", label: "Place", placeholder: "e.g. Madurai, Kochi" },
  { key: "animal", label: "Animal", placeholder: "e.g. Peacock, Tiger" },
  { key: "thing", label: "Thing", placeholder: "e.g. Umbrella, Brass lamp" }
];

let timerHandle = null;
let syncTimer = null;
let draft = { key: null, name: "", place: "", animal: "", thing: "" };
let autoEndedKey = null;
let lastFlushedStopKey = null;
let latestCtx = null;

export function cleanup() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  if (syncTimer) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Rounds",
      [3, 5, 7].map((n) => ({ value: n, label: `${n} rounds` })),
      Number(opts.totalRounds || 5),
      (v) => onChange({ totalRounds: v })
    ),
    optionChips(
      "Countdown after STOP!",
      [10, 15, 20].map((n) => ({ value: n, label: `${n}s` })),
      Number(opts.countdownSec || 15),
      (v) => onChange({ countdownSec: v })
    )
  );
  const customRow = el("div", null, "opt-row custom-pack-row");
  customRow.append(el("span", "Custom theme pack (optional, 4 comma-separated)", "opt-label"));
  const inp = document.createElement("input");
  inp.className = "input";
  inp.type = "text";
  inp.placeholder = "e.g. Movie, Food, Celebrity, Office Excuse";
  inp.value = opts.customCats || "";
  inp.addEventListener("change", () => onChange({ customCats: inp.value }));
  customRow.append(inp);
  wrap.append(customRow);
  return wrap;
}

function getActiveCats(room) {
  const raw = String(room?.options?.customCats || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (raw.length === 4) {
    return CATS.map((base, idx) => ({
      key: base.key,
      label: raw[idx].slice(0, 18),
      placeholder: `Starts with letter…`
    }));
  }
  return CATS;
}

function nextLetter(used) {
  const pool = LETTERS.filter((ch) => !used.includes(ch));
  return pickRandom(pool.length ? pool : LETTERS);
}

function startsWithLetter(val, letter) {
  const cleaned = (val || "").trim();
  return cleaned.length > 0 && cleaned[0].toUpperCase() === letter.toUpperCase();
}

function norm(val) {
  return (val || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function computeScores(playerIds, letter, answers, vetoes) {
  const roundPts = {};
  const details = {}; // details[cat][id] = { word, status: "unique"|"dup"|"invalid"|"empty", pts }
  playerIds.forEach((id) => (roundPts[id] = 0));

  CATS.forEach(({ key }) => {
    details[key] = {};
    const counts = {};
    playerIds.forEach((id) => {
      const raw = answers[id]?.[key] || "";
      const isVetoed = Boolean(vetoes?.[`${key}_${id}`]);
      if (isVetoed || !startsWithLetter(raw, letter)) return;
      const n = norm(raw);
      counts[n] = (counts[n] || 0) + 1;
    });

    playerIds.forEach((id) => {
      const raw = (answers[id]?.[key] || "").trim();
      const isVetoed = Boolean(vetoes?.[`${key}_${id}`]);
      if (!raw) {
        details[key][id] = { word: "", status: "empty", pts: 0 };
      } else if (isVetoed || !startsWithLetter(raw, letter)) {
        details[key][id] = { word: raw, status: "invalid", pts: 0 };
      } else {
        const n = norm(raw);
        const dup = counts[n] > 1;
        const pts = dup ? 5 : 10;
        details[key][id] = { word: raw, status: dup ? "dup" : "unique", pts };
        roundPts[id] += pts;
      }
    });
  });

  return { roundPts, details };
}

export function start(ctx) {
  const { playerIds } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Name Place Animal Thing.`);
    return;
  }
  const scores = {};
  playerIds.forEach((id) => (scores[id] = 0));
  const letter = nextLetter([]);

  ctx.setMsg("");
  ctx.updateRoom({
    phase: "play",
    round: 1,
    scores,
    npat: {
      matchId: Date.now(),
      letter,
      used: [letter],
      stopBy: null,
      deadline: null,
      answers: null,
      vetoes: null
    },
    winner: null,
    log: ""
  });
}

export function playAgain(ctx) {
  cleanup();
  draft = { key: null, name: "", place: "", animal: "", thing: "" };
  autoEndedKey = null;
  lastFlushedStopKey = null;
  ctx.updateRoom({
    phase: "lobby",
    scores: null,
    npat: null,
    winner: null,
    round: null,
    log: ""
  });
}

function flushDraft(ctx, currentKey) {
  if (draft.key !== currentKey) return;
  return ctx.setPath(`npat/answers/${ctx.my}`, {
    name: draft.name,
    place: draft.place,
    animal: draft.animal,
    thing: draft.thing
  });
}

function commitAndAdvance(ctx) {
  const { room, playerIds } = ctx;
  const npat = room.npat || {};
  const { roundPts } = computeScores(playerIds, npat.letter, npat.answers || {}, npat.vetoes || {});
  const scores = { ...(room.scores || {}) };
  playerIds.forEach((id) => (scores[id] = (scores[id] || 0) + (roundPts[id] || 0)));

  const totalRounds = Number(room.options?.totalRounds || 5);
  const roundNum = room.round || 1;

  if (roundNum >= totalRounds) {
    const topScore = Math.max(...playerIds.map((id) => scores[id] || 0));
    const winners = playerIds.filter((id) => (scores[id] || 0) === topScore);
    ctx.updateRoom({
      phase: "over",
      scores,
      winner: winners.map(ctx.nameOf).join(" & ")
    });
    return;
  }

  const used = Array.isArray(npat.used) ? npat.used.slice() : [];
  const letter = nextLetter(used);
  used.push(letter);

  ctx.updateRoom({
    phase: "play",
    round: roundNum + 1,
    scores,
    npat: {
      matchId: npat.matchId || 0,
      letter,
      used,
      stopBy: null,
      deadline: null,
      answers: null,
      vetoes: null
    }
  });
}

export function render(container, ctx) {
  latestCtx = ctx;
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const npat = room.npat || {};
  const roundNum = room.round || 1;
  const totalRounds = Number(room.options?.totalRounds || 5);
  const letter = npat.letter || "A";
  const roundKey = `${ctx.code}-${npat.matchId || 0}-${roundNum}`;

  if (room.phase === "play") {
    // Avoid rebuilding focused inputs if Firebase sent an update for the same active round
    const existingForm = document.getElementById("npat-play-root");
    if (existingForm && existingForm.dataset.key === roundKey) {
      updatePlayBanner(ctx, roundKey);
      return;
    }

    cleanup();

    if (draft.key !== roundKey) {
      const saved = npat.answers?.[my] || {};
      draft = {
        key: roundKey,
        name: saved.name || "",
        place: saved.place || "",
        animal: saved.animal || "",
        thing: saved.thing || ""
      };
    }

    const root = el("div");
    root.id = "npat-play-root";
    root.dataset.key = roundKey;

    const head = el("div", null, "npat-head");
    const letterTile = el("div", letter, "letter-tile");
    const metaCol = el("div", null, "npat-meta");
    metaCol.append(
      el("div", `Round ${roundNum} of ${totalRounds}`, "phase-tag"),
      el("h2", `Starts with "${letter}"`)
    );
    const thumb = imgEl(NPAT_ART, "Notebook", "npat-thumb");
    head.append(letterTile, metaCol, thumb);
    root.append(head);

    const banner = el("div", null, "callout");
    banner.id = "npat-stop-banner";
    banner.hidden = true;
    root.append(banner);

    const fields = el("div", null, "npat-fields");
    const activeCats = getActiveCats(room);
    const allValidCheck = () => activeCats.every(({ key }) => startsWithLetter(draft[key], letter));

    activeCats.forEach(({ key, label, placeholder }) => {
      const wrap = el("label", null, "npat-field");
      const topRow = el("span", null, "npat-label-row");
      topRow.append(el("span", label, "npat-label"));
      const dot = el("span", "", "status-dot");
      dot.id = `npat-dot-${key}`;
      topRow.append(dot);

      const input = document.createElement("input");
      input.type = "text";
      input.id = `npat-in-${key}`;
      input.className = "input";
      input.placeholder = placeholder;
      input.maxLength = 32;
      input.value = draft[key];
      input.autocomplete = "off";
      input.addEventListener("input", () => {
        draft[key] = input.value;
        dot.className = "status-dot" + (startsWithLetter(draft[key], letter) ? " ok" : draft[key].trim() ? " bad" : "");
        const stopBtn = document.getElementById("npat-stop-btn");
        if (stopBtn && !latestCtx?.room?.npat?.stopBy) {
          stopBtn.disabled = !allValidCheck();
        }
        if (syncTimer) clearTimeout(syncTimer);
        syncTimer = setTimeout(() => flushDraft(latestCtx || ctx, roundKey), 350);
      });
      input.addEventListener("blur", () => flushDraft(latestCtx || ctx, roundKey));

      dot.className = "status-dot" + (startsWithLetter(draft[key], letter) ? " ok" : draft[key].trim() ? " bad" : "");
      wrap.append(topRow, input);
      fields.append(wrap);
    });
    root.append(fields);

    const stopBtn = el("button", "STOP! I'm done", "btn go", async () => {
      if (!allValidCheck()) return;
      if (syncTimer) clearTimeout(syncTimer);
      await flushDraft(ctx, roundKey);
      const sec = Number(room.options?.countdownSec || 15);
      await ctx.updateRoom({
        "npat/stopBy": my,
        "npat/deadline": Date.now() + sec * 1000
      });
    });
    stopBtn.id = "npat-stop-btn";
    stopBtn.type = "button";
    stopBtn.disabled = !allValidCheck();
    root.append(stopBtn);

    if (isHost) {
      const hostBar = el("div", null, "host-bar");
      const endBtn = el("button", "End round & score now", "btn ghost", async () => {
        if (syncTimer) clearTimeout(syncTimer);
        await flushDraft(ctx, roundKey);
        ctx.updateRoom({ phase: "score" });
      });
      endBtn.type = "button";
      hostBar.append(endBtn);
      root.append(hostBar);
    }

    container.append(root);
    updatePlayBanner(ctx, roundKey);
    return;
  }

  cleanup();

  if (room.phase === "score") {
    const { roundPts, details } = computeScores(playerIds, letter, npat.answers || {}, npat.vetoes || {});
    container.append(
      el("div", `Round ${roundNum} of ${totalRounds} · Letter "${letter}"`, "phase-tag"),
      el("h2", "Review & Score"),
      el(
        "p",
        isHost
          ? "Tap any answer to veto/restore it. Unique = 10 pts, duplicate = 5 pts."
          : "Host can veto invalid words before moving to the next round.",
        "note"
      )
    );

    getActiveCats(room).forEach(({ key, label }) => {
      const block = el("div", null, "score-block");
      block.append(el("h3", label, "score-cat"));
      playerIds.forEach((id) => {
        const entry = details[key][id];
        const isVetoed = Boolean(npat.vetoes?.[`${key}_${id}`]);
        const row = el(
          isHost && entry.word ? "button" : "div",
          null,
          `score-row st-${entry.status}` + (isHost && entry.word ? " clickable" : ""),
          isHost && entry.word
            ? () => ctx.setPath(`npat/vetoes/${key}_${id}`, isVetoed ? null : true)
            : null
        );
        if (row.tagName === "BUTTON") row.type = "button";
        const left = el("div", null, "score-left");
        left.append(
          el("span", nameOf(id), "score-player"),
          el("span", entry.word || "—", "score-word" + (isVetoed ? " veto" : ""))
        );
        const ptsBadge = el("span", `+${entry.pts}`, `badge badge-${entry.status === "unique" ? "good" : entry.status === "dup" ? "gold" : "soft"}`);
        row.append(left, ptsBadge);
        block.append(row);
      });
      container.append(block);
    });

    const totals = {};
    playerIds.forEach((id) => (totals[id] = (room.scores?.[id] || 0) + (roundPts[id] || 0)));
    container.append(el("h3", "Projected Standings", "section-head"), leaderboard(playerIds, totals, nameOf, [my]));

    if (isHost) {
      const label = roundNum >= totalRounds ? "Commit & see winner" : `Commit & next round (${roundNum + 1}/${totalRounds})`;
      const btn = el("button", label, "btn go", () => commitAndAdvance(ctx));
      btn.type = "button";
      container.append(btn);
    } else {
      container.append(el("p", "Waiting for host to confirm scores…", "note center"));
    }
    return;
  }

  // Over
  container.append(
    el("div", "Final Results", "phase-tag"),
    el("h2", `${room.winner} wins!`),
    leaderboard(playerIds, room.scores || {}, nameOf, [my])
  );
  if (isHost) {
    const btn = el("button", "Back to lobby", "btn go", () => playAgain(ctx));
    btn.type = "button";
    container.append(btn);
  } else {
    container.append(el("p", "Waiting for the host to start again…", "note center"));
  }
}

function updatePlayBanner(ctx, roundKey) {
  const banner = document.getElementById("npat-stop-banner");
  const stopBtn = document.getElementById("npat-stop-btn");
  if (!banner) return;

  const npat = ctx.room.npat || {};
  if (!npat.stopBy || !npat.deadline) {
    banner.hidden = true;
    return;
  }

  banner.hidden = false;
  banner.className = "callout callout-danger";
  if (stopBtn) stopBtn.hidden = true;

  if (lastFlushedStopKey !== roundKey) {
    lastFlushedStopKey = roundKey;
    if (syncTimer) clearTimeout(syncTimer);
    flushDraft(latestCtx || ctx, roundKey);
  }

  if (timerHandle) clearInterval(timerHandle);
  const paint = () => {
    const rem = Math.max(0, (npat.deadline - Date.now()) / 1000);
    banner.textContent = `${ctx.nameOf(npat.stopBy)} hit STOP! Locking answers in ${formatClock(rem)}`;
    if (rem <= 0) {
      clearInterval(timerHandle);
      timerHandle = null;
      if (autoEndedKey !== roundKey) {
        autoEndedKey = roundKey;
        if (syncTimer) clearTimeout(syncTimer);
        const cur = latestCtx || ctx;
        flushDraft(cur, roundKey);
        if (cur.isHost) {
          setTimeout(() => {
            const c = latestCtx || cur;
            if (c.room?.phase === "play") c.updateRoom({ phase: "score" });
          }, 500);
        }
      }
    }
  };
  paint();
  timerHandle = setInterval(paint, 250);
}
