import { el, shuffle, optionChips, leaderboard, formatClock } from "../utils.js";
import { playSfx } from "../sound.js";

const DG_ART = "./assets/drawguess_card.svg";
const PALETTE = ["#223E5B", "#F69176", "#2D9E72", "#F2C066", "#D95944", "#4C7DAE", "#FCF8F3"];

const WORDS = [
  "Coffee Mug", "Stapler", "Laptop", "Printer", "Elevator", "Whiteboard",
  "Headphones", "Umbrella", "Bicycle", "Samosa", "Pizza", "Rocket",
  "Rainbow", "Volcano", "Guitar", "Sunglasses", "Backpack", "Trophy",
  "Penguin", "Cactus", "Popcorn", "Compass", "Airplane", "Telescope",
  "Calendar", "Keyboard", "Ice Cream", "Lighthouse", "Notebook", "Sandwich",
  "Balloon", "Traffic Light", "Alarm Clock", "Sneaker", "Crown", "Envelope"
];

export const meta = {
  id: "drawguess",
  name: "Draw & Guess",
  tag: "Live Canvas Party",
  shortDesc: "Sketch the secret word on a live shared canvas while your squad races to guess it before the timer hits zero!",
  cover: DG_ART,
  minPlayers: 2,
  maxPlayers: 10,
  accent: "#2D9E72",
  icon: `<path d="M12 19l7-7 3 3-7 7-3-3Z"/><path d="m18 13-1.5-7.5L2 2l3.5 14.5L13 18l5-5Z"/>`,
  rules: [
    "Players take turns as the Artist while everyone else tries to guess the secret word.",
    "Draw smoothly using mouse or touch — pick colors, brush sizes, Undo, or Clear.",
    "First correct guess earns +15 pts (and +10 for the Artist); subsequent correct guesses earn +10 pts!",
    "No letters or numbers allowed on the canvas — keep it playful."
  ],
  defaultOptions: {
    roundSec: 60,
    roundsPerPlayer: 1,
    customWords: ""
  }
};

let timerHandle = null;
let drawColor = "#223E5B";
let brushSize = 4;
let localStrokes = [];
let drawing = false;
let currentStroke = null;
let guessDraft = "";

export function cleanup() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
  drawing = false;
  currentStroke = null;
}

export function getTurnInfo(room) {
  const dg = room?.dg;
  if (!dg || room.phase === "lobby" || room.phase === "over") return null;
  return dg.drawer ? { playerId: dg.drawer, key: `dg:${dg.turnIndex}:${room.phase}`, label: "Your turn to draw!" } : null;
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Round timer",
      [45, 60, 90].map((n) => ({ value: n, label: `${n}s` })),
      Number(opts.roundSec || 60),
      (v) => onChange({ roundSec: v })
    ),
    optionChips(
      "Turns each",
      [1, 2].map((n) => ({ value: n, label: `${n}x` })),
      Number(opts.roundsPerPlayer || 1),
      (v) => onChange({ roundsPerPlayer: v })
    )
  );
  const customRow = el("div", null, "opt-row custom-pack-row");
  customRow.append(el("span", "Custom draw words (optional, comma-separated)", "opt-label"));
  const ta = document.createElement("textarea");
  ta.className = "input custom-pack-input";
  ta.rows = 2;
  ta.placeholder = "e.g. Zoom Call, Biryani, Filter Coffee, Appraisal";
  ta.value = opts.customWords || "";
  ta.addEventListener("change", () => onChange({ customWords: ta.value }));
  customRow.append(ta);
  wrap.append(customRow);
  return wrap;
}

function getWordPool(room) {
  const extra = String(room.options?.customWords || "")
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 60);
  return extra.length ? [...extra, ...WORDS] : WORDS;
}

function pickWordChoices(pool, used = []) {
  const fresh = pool.filter((w) => !used.includes(w));
  const src = shuffle(fresh.length >= 3 ? fresh : pool);
  return src.slice(0, 3);
}

function normWord(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function maskWord(word) {
  return String(word || "")
    .split("")
    .map((ch) => (ch === " " ? "  " : "_"))
    .join(" ");
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Draw & Guess.`);
    return;
  }
  const roundsEach = Number(room.options?.roundsPerPlayer || 1);
  let order = [];
  for (let i = 0; i < roundsEach; i++) order = order.concat(shuffle(playerIds));
  const scores = {};
  playerIds.forEach((id) => { scores[id] = 0; });
  const choices = pickWordChoices(getWordPool(room), []);
  guessDraft = "";
  localStrokes = [];
  ctx.updateRoom({
    phase: "pick",
    scores,
    dg: {
      matchId: Date.now(),
      order,
      turnIndex: 0,
      round: 1,
      drawer: order[0],
      word: null,
      choices,
      used: [],
      strokes: [],
      guessed: {},
      guessesLog: [],
      deadline: null
    },
    winner: null,
    log: ""
  });
}

export function playAgain(ctx) {
  cleanup();
  localStrokes = [];
  guessDraft = "";
  ctx.updateRoom({ phase: "lobby", scores: null, dg: null, winner: null, log: "" });
}

function advanceTurn(ctx) {
  const { room, playerIds } = ctx;
  const dg = room.dg || {};
  const nextIdx = (dg.turnIndex || 0) + 1;
  const order = Array.isArray(dg.order) ? dg.order : playerIds;
  const scores = { ...(room.scores || {}) };
  if (nextIdx >= order.length) {
    const top = Math.max(...playerIds.map((id) => scores[id] || 0));
    const winners = playerIds.filter((id) => (scores[id] || 0) === top);
    if (ctx.recordWin) ctx.recordWin(winners, scores);
    if (ctx.postEvent) ctx.postEvent(`${winners.map(ctx.nameOf).join(" & ")} won Draw & Guess! 🎨`);
    ctx.updateRoom({ phase: "over", winner: winners.map(ctx.nameOf).join(" & "), scores });
    return;
  }
  const used = Array.isArray(dg.used) ? dg.used.slice() : [];
  if (dg.word) used.push(dg.word);
  const choices = pickWordChoices(getWordPool(room), used);
  localStrokes = [];
  guessDraft = "";
  ctx.updateRoom({
    phase: "pick",
    dg: {
      matchId: dg.matchId || 0,
      order,
      turnIndex: nextIdx,
      round: nextIdx + 1,
      drawer: order[nextIdx],
      word: null,
      choices,
      used,
      strokes: [],
      guessed: {},
      guessesLog: [],
      deadline: null
    },
    log: ""
  });
}

function drawStrokesOnCanvas(canvas, strokes) {
  const c = canvas.getContext("2d");
  if (!c) return;
  c.fillStyle = "#FCF8F3";
  c.fillRect(0, 0, canvas.width, canvas.height);
  (strokes || []).forEach((st) => {
    if (!st || !Array.isArray(st.pts) || st.pts.length < 2) return;
    c.strokeStyle = st.color || "#223E5B";
    c.lineWidth = Number(st.size || 4);
    c.lineCap = "round";
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(st.pts[0][0] * canvas.width, st.pts[0][1] * canvas.height);
    for (let i = 1; i < st.pts.length; i++) {
      c.lineTo(st.pts[i][0] * canvas.width, st.pts[i][1] * canvas.height);
    }
    c.stroke();
  });
}

function updateLiveElements(ctx) {
  const dg = ctx.room?.dg || {};
  const canvas = document.getElementById("dg-canvas");
  if (canvas && dg.drawer !== ctx.my) {
    drawStrokesOnCanvas(canvas, dg.strokes || []);
  }
  const feed = document.getElementById("dg-guess-feed");
  if (feed) {
    feed.textContent = "";
    (dg.guessesLog || []).slice(-6).forEach((entry) => {
      feed.append(el("div", entry.text, "dg-feed-item" + (entry.ok ? " ok" : "")));
    });
  }
  const scoreMini = document.getElementById("dg-guessed-count");
  if (scoreMini) {
    const gCount = Object.keys(dg.guessed || {}).length;
    scoreMini.textContent = `${gCount}/${Math.max(1, ctx.playerIds.length - 1)} guessed`;
  }
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const dg = room.dg || {};
  const isDrawer = dg.drawer === my;
  const roundSec = Number(room.options?.roundSec || 60);
  const playKey = `${ctx.code}-${dg.matchId || 0}-${dg.round || 1}-${dg.drawer || ""}`;

  if (room.phase === "play") {
    const existing = document.getElementById("dg-play-root");
    if (existing && existing.dataset.key === playKey) {
      updateLiveElements(ctx);
      return;
    }
  }

  cleanup();
  const root = el("div", null, "dg-root");

  if (room.phase === "pick") {
    const card = el("section", null, "surface center-card");
    card.append(el("span", `Round ${dg.round || 1} of ${(dg.order || []).length}`, "phase-tag"));
    if (isDrawer) {
      card.append(el("h2", "Pick a word to draw!"), el("p", "Only you can see the word until the round ends.", "note"));
      const row = el("div", null, "dg-choice-row");
      (dg.choices || []).forEach((word) => {
        const btn = el("button", word, "btn go", () => {
          playSfx("turn");
          localStrokes = [];
          ctx.updateRoom({
            phase: "play",
            "dg/word": word,
            "dg/strokes": [],
            "dg/guessed": {},
            "dg/guessesLog": [],
            "dg/deadline": Date.now() + roundSec * 1000
          });
        });
        btn.type = "button";
        row.append(btn);
      });
      card.append(row);
    } else {
      card.append(
        el("h2", `${nameOf(dg.drawer)} is picking a word…`),
        el("p", "Get ready to guess as soon as they start sketching!", "note")
      );
    }
    root.append(card);
    container.append(root);
    return;
  }

  if (room.phase === "over") {
    const card = el("section", null, "surface center-card");
    card.append(
      el("span", "Game Over", "phase-tag"),
      el("h2", `${room.winner || "Squad"} Wins! 🎨`),
      leaderboard(playerIds, room.scores || {}, nameOf, [my])
    );
    if (isHost) {
      const btn = el("button", "Play Again", "btn go", () => playAgain(ctx));
      btn.type = "button";
      card.append(btn);
    }
    root.append(card);
    container.append(root);
    return;
  }

  if (room.phase === "round_end") {
    const card = el("section", null, "surface center-card");
    card.append(
      el("span", "Round Complete", "phase-tag"),
      el("h2", `The word was: ${dg.word || "?"}`),
      leaderboard(playerIds, room.scores || {}, nameOf, [my])
    );
    if (isHost) {
      const nextBtn = el("button", "Next Artist →", "btn go", () => advanceTurn(ctx));
      nextBtn.type = "button";
      card.append(nextBtn);
    }
    root.append(card);
    container.append(root);
    return;
  }

  // Active play view (preserved across remote stroke updates so guess input keeps focus!)
  root.id = "dg-play-root";
  root.dataset.key = playKey;

  const hud = el("div", null, "mgr-hud dg-hud");
  const clockEl = el("span", formatClock(roundSec), "mgr-hud-item gold");
  const clueEl = el("strong", isDrawer ? `Draw: ${dg.word}` : maskWord(dg.word), "dg-word-clue");
  const gCountEl = el("span", `0/${Math.max(1, playerIds.length - 1)} guessed`, "mgr-hud-item");
  gCountEl.id = "dg-guessed-count";
  hud.append(clockEl, clueEl, gCountEl);
  root.append(hud);

  const canvasWrap = el("div", null, "dg-canvas-wrap");
  const canvas = document.createElement("canvas");
  canvas.id = "dg-canvas";
  canvas.className = "dg-canvas";
  canvas.width = 640;
  canvas.height = 400;
  canvasWrap.append(canvas);
  root.append(canvasWrap);

  if (isDrawer) {
    localStrokes = Array.isArray(dg.strokes) ? dg.strokes.slice() : [];
    drawStrokesOnCanvas(canvas, localStrokes);

    const tools = el("div", null, "dg-tools");
    const colorRow = el("div", null, "dg-colors");
    PALETTE.forEach((col) => {
      const sw = el("button", "", "dg-swatch" + (drawColor === col ? " on" : ""), () => {
        drawColor = col;
        tools.querySelectorAll(".dg-swatch").forEach((b) => b.classList.remove("on"));
        sw.classList.add("on");
      });
      sw.type = "button";
      sw.style.backgroundColor = col;
      sw.setAttribute("aria-label", `Color ${col}`);
      colorRow.append(sw);
    });
    const actRow = el("div", null, "dg-tool-acts");
    [
      { lbl: "Fine", s: 3 },
      { lbl: "Med", s: 6 },
      { lbl: "Bold", s: 12 }
    ].forEach((b) => {
      const btn = el("button", b.lbl, "chip" + (brushSize === b.s ? " on" : ""), () => {
        brushSize = b.s;
        actRow.querySelectorAll(".chip").forEach((c) => c.classList.remove("on"));
        btn.classList.add("on");
      });
      btn.type = "button";
      actRow.append(btn);
    });
    const undoBtn = el("button", "Undo", "tb-btn", () => {
      localStrokes.pop();
      drawStrokesOnCanvas(canvas, localStrokes);
      ctx.setPath("dg/strokes", localStrokes);
    });
    undoBtn.type = "button";
    const clearBtn = el("button", "Clear", "tb-btn", () => {
      localStrokes = [];
      drawStrokesOnCanvas(canvas, localStrokes);
      ctx.setPath("dg/strokes", []);
    });
    clearBtn.type = "button";
    actRow.append(undoBtn, clearBtn);
    tools.append(colorRow, actRow);
    root.append(tools);

    const getPt = (e) => {
      const rect = canvas.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return [
        Math.round(((t.clientX - rect.left) / rect.width) * 1000) / 1000,
        Math.round(((t.clientY - rect.top) / rect.height) * 1000) / 1000
      ];
    };
    const startDraw = (e) => {
      e.preventDefault();
      drawing = true;
      currentStroke = { color: drawColor, size: brushSize, pts: [getPt(e)] };
      localStrokes.push(currentStroke);
    };
    const moveDraw = (e) => {
      if (!drawing || !currentStroke) return;
      e.preventDefault();
      const pt = getPt(e);
      const last = currentStroke.pts[currentStroke.pts.length - 1];
      if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) < 0.008) return;
      if (currentStroke.pts.length < 90) currentStroke.pts.push(pt);
      drawStrokesOnCanvas(canvas, localStrokes);
    };
    const endDraw = () => {
      if (!drawing) return;
      drawing = false;
      currentStroke = null;
      ctx.setPath("dg/strokes", localStrokes.slice(-55));
    };
    canvas.addEventListener("mousedown", startDraw);
    canvas.addEventListener("mousemove", moveDraw);
    window.addEventListener("mouseup", endDraw);
    canvas.addEventListener("touchstart", startDraw, { passive: false });
    canvas.addEventListener("touchmove", moveDraw, { passive: false });
    canvas.addEventListener("touchend", endDraw);
  } else {
    drawStrokesOnCanvas(canvas, dg.strokes || []);
    const alreadyGuessed = Boolean(dg.guessed?.[my]);
    if (!ctx.isSpectator && !alreadyGuessed) {
      const form = el("form", null, "dg-guess-form");
      const inp = document.createElement("input");
      inp.type = "text";
      inp.className = "input";
      inp.placeholder = "Type your guess…";
      inp.value = guessDraft;
      inp.maxLength = 40;
      inp.autocomplete = "off";
      inp.addEventListener("input", () => { guessDraft = inp.value; });
      const btn = el("button", "Guess", "btn go");
      btn.type = "submit";
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const text = guessDraft.trim();
        if (!text) return;
        const latest = ctx.room?.dg || {};
        if (latest.guessed?.[my]) return;
        const ok = normWord(text) === normWord(latest.word);
        guessDraft = "";
        inp.value = "";
        const logArr = (latest.guessesLog || []).slice(-10);
        if (ok) {
          playSfx("win");
          const prevCount = Object.keys(latest.guessed || {}).length;
          const pts = prevCount === 0 ? 15 : 10;
          const scores = { ...(ctx.room?.scores || {}) };
          scores[my] = (scores[my] || 0) + pts;
          scores[latest.drawer] = (scores[latest.drawer] || 0) + (prevCount === 0 ? 10 : 5);
          const nextGuessed = { ...(latest.guessed || {}), [my]: true };
          logArr.push({ text: `✓ ${nameOf(my)} guessed it! (+${pts})`, ok: true });
          const allDone = Object.keys(nextGuessed).length >= Math.max(1, playerIds.length - 1);
          ctx.updateRoom({
            scores,
            "dg/guessed": nextGuessed,
            "dg/guessesLog": logArr,
            ...(allDone ? { phase: "round_end" } : {})
          });
          if (ctx.postEvent) ctx.postEvent(`${nameOf(my)} guessed the drawing!`);
          inp.disabled = true;
          btn.disabled = true;
          inp.placeholder = "You guessed it!";
        } else {
          playSfx("click");
          logArr.push({ text: `${nameOf(my)}: ${text}`, ok: false });
          ctx.setPath("dg/guessesLog", logArr);
        }
      });
      form.append(inp, btn);
      root.append(form);
    } else if (alreadyGuessed) {
      root.append(el("p", "✓ You guessed the word! Waiting for others…", "msg-banner"));
    }
  }

  const feed = el("div", null, "dg-guess-feed");
  feed.id = "dg-guess-feed";
  root.append(feed);

  if (isHost) {
    const endEarly = el("button", "Reveal Word & End Round", "btn ghost", () => {
      ctx.updateRoom({ phase: "round_end" });
    });
    endEarly.type = "button";
    root.append(endEarly);
  }

  container.append(root);
  updateLiveElements(ctx);

  const tick = () => {
    const left = Math.max(0, Math.ceil(((ctx.room?.dg?.deadline || 0) - Date.now()) / 1000));
    clockEl.textContent = formatClock(left);
    if (left === 0 && isHost && ctx.room?.phase === "play") {
      cleanup();
      ctx.updateRoom({ phase: "round_end" });
    }
  };
  tick();
  timerHandle = setInterval(tick, 500);
}
