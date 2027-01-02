import { el, optionChips, storageGet, storageSet, formatClock } from "../utils.js";
import { playSfx } from "../sound.js";
import { isBotId, makeBotId, pickBotName } from "../bots.js";
import { seededRandom, recordGamePlay, recordGameResult } from "../stats.js";

const RR_ART = "./assets/roadrash_card.svg";
const BEST_KEY = "fgRoadRashBest";

const TRACKS = {
  coast: {
    label: "Sunset Coast",
    skyTop: "#F8E5D4",
    skyBot: "#F2C6A6",
    sun: "#FFE8CF",
    hillFar: "#D7EAE1",
    hillNear: "#B7DAC9",
    grassA: "#DCEEE4",
    grassB: "#CBE3D6",
    roadA: "#243D56",
    roadB: "#20374E",
    curbA: "#F69176",
    curbB: "#FCF8F3",
    stripe: "#F5D799",
    propType: "palm"
  },
  highway: {
    label: "Metro Highway",
    skyTop: "#DCE9F3",
    skyBot: "#F2ECE0",
    sun: "#FFF4DC",
    hillFar: "#C5D5E4",
    hillNear: "#A4BBD0",
    grassA: "#E7DFD2",
    grassB: "#DDD2C2",
    roadA: "#2A3644",
    roadB: "#232E3A",
    curbA: "#F2C066",
    curbB: "#FCF8F3",
    stripe: "#FCF8F3",
    propType: "tower"
  },
  night: {
    label: "Night Run",
    skyTop: "#101B29",
    skyBot: "#1F3650",
    sun: "#F6C99E",
    hillFar: "#1A2E44",
    hillNear: "#152639",
    grassA: "#162A36",
    grassB: "#13242F",
    roadA: "#1D2C3D",
    roadB: "#182534",
    curbA: "#F69176",
    curbB: "#3A5A78",
    stripe: "#F69176",
    propType: "lamp"
  }
};

const DIFFS = {
  cruiser: { label: "Cruiser", length: 7200, aiSpeed: 0.78, trafficCount: 84, dmgScale: 0.75 },
  racer: { label: "Racer", length: 10800, aiSpeed: 0.9, trafficCount: 128, dmgScale: 1.0 },
  maniac: { label: "Maniac", length: 14400, aiSpeed: 1.02, trafficCount: 170, dmgScale: 1.25 }
};

const BIKE_COLORS = [
  { body: "#F69176", helmet: "#FCF8F3", accent: "#D95944", name: "Coral" },
  { body: "#2D9E72", helmet: "#F2C066", accent: "#1F6F52", name: "Mint" },
  { body: "#5BA4E5", helmet: "#FCF8F3", accent: "#223E5B", name: "Sky" },
  { body: "#F2C066", helmet: "#223E5B", accent: "#A8641D", name: "Honey" },
  { body: "#E36B8B", helmet: "#FCF8F3", accent: "#8E2B4A", name: "Berry" }
];

export const meta = {
  id: "roadrash",
  name: "Road Rash",
  tag: "Highway Combat Race",
  shortDesc: "Race bikes on a curving highway for 1 to 5 players! Dodge traffic, hit Nitro, and punch rivals off the road.",
  cover: RR_ART,
  minPlayers: 1,
  maxPlayers: 5,
  supportsBots: true,
  accent: "#D95944",
  icon: `<circle cx="6.5" cy="16.5" r="3.5"/><circle cx="17.5" cy="16.5" r="3.5"/><path d="M10 16.5h4l2-5.5h-5l-2-3h3"/><path d="M15 8h3l1.5 3"/>`,
  rules: [
    "Choose 1 to 5 racers — play Solo time trial, fill empty seats with AI bikers (JARVIS, Samantha, TARS…), or invite friends with a room code!",
    "Steer with Arrow Keys / A & D (or mobile Left/Right buttons). Up/W accelerates, Down/S brakes.",
    "Press Space / Z to Punch Left, X to Kick Right when alongside a rival to knock them off balance and earn +250 takedown bonus!",
    "Hit golden Boost Pads or dodge close past cars to charge Nitro (Shift), and avoid oil slicks!",
    "First biker to cross the Finish Line wins!"
  ],
  defaultOptions: {
    racers: 5,
    track: "coast",
    difficulty: "racer"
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
      "Players (1–5)",
      [1, 2, 3, 4, 5].map((n) => ({ value: n, label: n === 1 ? "1 (Solo)" : `${n}` })),
      Number(opts.racers || 5),
      (v) => onChange({ racers: v })
    ),
    optionChips(
      "Track",
      Object.entries(TRACKS).map(([k, v]) => ({ value: k, label: v.label })),
      opts.track || "coast",
      (v) => onChange({ track: v })
    ),
    optionChips(
      "Difficulty",
      Object.entries(DIFFS).map(([k, v]) => ({ value: k, label: v.label })),
      opts.difficulty || "racer",
      (v) => onChange({ difficulty: v })
    )
  );
  return wrap;
}

export function generateCourse(seed = 1337, difficulty = "racer") {
  const cfg = DIFFS[difficulty] || DIFFS.racer;
  const rng = seededRandom(seed);
  const length = cfg.length;

  // Curve zones along distance
  const curves = [];
  let cursor = 180;
  while (cursor < length - 200) {
    const span = 180 + Math.floor(rng() * 240);
    const dir = rng() < 0.3 ? 0 : rng() < 0.5 ? -1 : 1;
    const strength = dir * (0.45 + rng() * 0.75);
    curves.push({ start: cursor, end: cursor + span, curve: strength });
    cursor += span + 110 + Math.floor(rng() * 140);
  }

  // Traffic cars, oil slicks & boost pads
  const objects = [];
  const laneChoices = [-0.62, -0.22, 0.22, 0.62];
  for (let i = 0; i < cfg.trafficCount; i++) {
    const z = 200 + Math.floor((i + rng() * 0.65) * ((length - 360) / cfg.trafficCount));
    const lane = laneChoices[Math.floor(rng() * laneChoices.length)];
    const roll = rng();
    const kind = roll < 0.14 ? "boost" : roll < 0.28 ? "oil" : roll < 0.48 ? "bus" : "car";
    const speed = kind === "car" ? 28 + rng() * 14 : kind === "bus" ? 20 + rng() * 10 : 0;
    const colorPool = ["#FCF8F3", "#4C7DAE", "#F2C066", "#EBCBB0", "#D95944", "#6BB39B"];
    const color = colorPool[Math.floor(rng() * colorPool.length)];
    objects.push({ id: i, z, lane, kind, speed, color, passed: false });
  }

  return { length, curves, objects };
}

export function curveAt(course, z) {
  for (const seg of course.curves || []) {
    if (z >= seg.start && z <= seg.end) return seg.curve;
  }
  return 0;
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  const opts = { ...meta.defaultOptions, ...(room.options || {}) };
  const targetCount = Math.max(1, Math.min(5, Number(opts.racers || Math.max(playerIds.length, 1))));
  const allPlayers = { ...(room.players || {}) };
  const existingIds = playerIds.slice();
  const existingNames = existingIds.map((id) => allPlayers[id]?.name || "Racer");

  // Fill remaining slots up to targetCount with iconic AI bikers if requested (>1)
  while (existingIds.length < targetCount) {
    const bId = makeBotId(existingIds);
    const bName = pickBotName(existingNames);
    existingIds.push(bId);
    existingNames.push(bName);
    allPlayers[bId] = { name: bName, alive: true, isBot: true, joinedAt: Date.now() + existingIds.length };
  }

  const order = existingIds.slice(0, 5);
  const racers = {};
  const spread = order.length === 1 ? [0] : order.map((_, i) => -0.62 + (1.24 * i) / (order.length - 1));
  order.forEach((uid, i) => {
    racers[uid] = {
      uid,
      name: allPlayers[uid]?.name || "Racer",
      isBot: isBotId(uid) || Boolean(allPlayers[uid]?.isBot),
      colorIdx: i % BIKE_COLORS.length,
      dist: 0,
      lane: spread[i],
      speed: 0,
      hp: 100,
      takedowns: 0,
      finishedAt: null,
      score: 0
    };
  });

  const seed = Math.floor(Math.random() * 999999) + 1;
  const startAt = Date.now() + 2600;
  ctx.setMsg("");
  ctx.updateRoom({
    phase: "race",
    players: allPlayers,
    winner: null,
    rr: {
      matchId: Date.now(),
      seed,
      track: opts.track || "coast",
      difficulty: opts.difficulty || "racer",
      targetCount: order.length,
      startAt,
      order,
      racers,
      hits: {},
      winnerId: null
    }
  });
}

export function playAgain(ctx) {
  cleanup();
  ctx.updateRoom({ phase: "lobby", rr: null, winner: null, log: "" });
}

function loadBestTime() {
  const n = Number(storageGet(BEST_KEY, "0"));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function saveBestTime(sec) {
  const prev = loadBestTime();
  if (!prev || sec < prev) {
    storageSet(BEST_KEY, sec.toFixed(1));
    return true;
  }
  return false;
}

export function render(container, ctx) {
  const { room, my, isHost, isSpectator } = ctx;
  const rr = room?.rr;
  if (!rr) {
    cleanup();
    return;
  }

  // Keep canvas & 60fps loop alive when remote racer updates arrive!
  const raceKey = `${ctx.code}-${rr.matchId || 0}`;
  const existing = document.getElementById("rr-play-root");
  if (existing && existing.dataset.key === raceKey) {
    if (window.__rrSyncHook) window.__rrSyncHook(room.rr);
    return;
  }

  cleanup();

  const trackCfg = TRACKS[rr.track] || TRACKS.coast;
  const diffCfg = DIFFS[rr.difficulty] || DIFFS.racer;
  const course = generateCourse(rr.seed || 1337, rr.difficulty || "racer");
  const order = Array.isArray(rr.order) ? rr.order : [my];
  const racersState = {};
  order.forEach((uid) => {
    const base = rr.racers?.[uid] || {};
    racersState[uid] = {
      uid,
      name: base.name || ctx.nameOf(uid) || "Racer",
      isBot: Boolean(base.isBot) || isBotId(uid),
      colorIdx: Number(base.colorIdx || 0) % BIKE_COLORS.length,
      dist: Number(base.dist || 0),
      lane: Number(base.lane || 0),
      speed: Number(base.speed || 0),
      hp: Number(base.hp ?? 100),
      takedowns: Number(base.takedowns || 0),
      finishedAt: base.finishedAt || null,
      score: Number(base.score || 0),
      wobble: 0,
      swingSide: 0,
      swingTimer: 0,
      stun: 0
    };
  });

  // Mutable traffic instances for smooth motion
  const traffic = course.objects.map((o) => ({ ...o }));
  const particles = [];
  const processedHits = new Set();
  const checkpointsHit = new Set();

  let me = !isSpectator && racersState[my] ? racersState[my] : null;
  let nitro = 100;
  let maxSpeedBase = rr.difficulty === "maniac" ? 132 : rr.difficulty === "cruiser" ? 108 : 120;
  let raceEnded = room.phase === "over" || Boolean(rr.winnerId);
  let finishSent = Boolean(me?.finishedAt);
  let lastSyncAt = 0;
  let lastTs = 0;
  let rafId = null;
  let disposed = false;
  let bannerText = "";
  let bannerUntil = 0;
  let nearMissCooldown = 0;
  let shakeTimer = 0;
  let hitStop = 0;
  let newBest = false;

  const keys = { left: false, right: false, up: false, down: false, nitro: false };
  const touch = { left: false, right: false, brake: false, nitro: false };

  function showToast(text, ms = 1500) {
    bannerText = text;
    bannerUntil = performance.now() + ms;
  }

  function addParticles(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 260,
        vy: -Math.random() * 180 - 40,
        life: 0.35 + Math.random() * 0.25,
        maxLife: 0.55,
        color,
        r: 2.5 + Math.random() * 3.5
      });
    }
  }

  function updateRemoteSnapshot(latestRr) {
    if (!latestRr) return;
    if (latestRr.winnerId && !raceEnded) {
      // Keep racing until player finishes, just record winner
    }
    order.forEach((uid) => {
      if (uid === my && me) return;
      if (isHost && racersState[uid]?.isBot) return; // host owns bots locally
      const remote = latestRr.racers?.[uid];
      if (!remote || !racersState[uid]) return;
      const local = racersState[uid];
      local.dist = Number(remote.dist || 0);
      local.lane = Number(remote.lane || 0);
      local.speed = Number(remote.speed || 0);
      local.hp = Number(remote.hp ?? 100);
      local.takedowns = Number(remote.takedowns || 0);
      local.finishedAt = remote.finishedAt || local.finishedAt;
      local.score = Number(remote.score || 0);
    });

    // Apply incoming combat hits directed at my bike
    const hits = latestRr.hits || {};
    Object.entries(hits).forEach(([hid, h]) => {
      if (processedHits.has(hid) || !h) return;
      processedHits.add(hid);
      if (me && h.target === my && !me.finishedAt) {
        me.hp = Math.max(0, me.hp - Number(h.dmg || 20));
        me.lane = Math.max(-0.92, Math.min(0.92, me.lane + Number(h.push || 0.25)));
        me.wobble = 0.55;
        me.speed *= 0.72;
        shakeTimer = 0.22;
        playSfx("buzz");
        showToast(`${h.byName || "Rival"} slammed you!`, 1200);
        if (me.hp <= 0) {
          me.stun = 1.6;
          me.speed = 16;
          me.hp = 60;
          showToast("WIPEOUT! Recovering…", 1600);
        }
      }
    });

    if (latestRr.winnerId && order.every((id) => racersState[id]?.finishedAt)) {
      showResults();
    }
  }
  window.__rrSyncHook = updateRemoteSnapshot;

  function triggerAttack(side) {
    if (!me || me.finishedAt || me.stun > 0 || Date.now() < rr.startAt) return;
    if (me.swingTimer > 0) return;
    me.swingSide = side; // -1 left, 1 right
    me.swingTimer = 0.28;
    playSfx("card");

    // Check side reach against all rival bikes (human or AI!)
    let hitSomeone = false;
    order.forEach((uid) => {
      if (uid === my) return;
      const opp = racersState[uid];
      if (!opp || opp.finishedAt) return;
      const dz = opp.dist - me.dist;
      const dl = opp.lane - me.lane;
      const rightDir = side === -1 ? dl < 0.08 && dl > -0.62 : dl > -0.08 && dl < 0.62;
      if (Math.abs(dz) < 15 && rightDir) {
        hitSomeone = true;
        const dmg = Math.round(28 * (1 + (nitro > 50 ? 0.15 : 0)));
        opp.hp = Math.max(0, opp.hp - dmg);
        opp.lane = Math.max(-0.92, Math.min(0.92, opp.lane + side * 0.34));
        opp.wobble = 0.5;
        opp.speed = Math.max(18, opp.speed * 0.72);
        me.score += 60;
        nitro = Math.min(100, nitro + 18);
        shakeTimer = 0.16;
        hitStop = 0.04;
        addParticles(canvas.width * 0.5 + dl * 170, canvas.height * 0.68, "#F2C066", 14);
        playSfx("alert");

        if (opp.hp <= 0) {
          me.takedowns += 1;
          me.score += 250;
          nitro = Math.min(100, nitro + 40);
          opp.stun = 1.9;
          opp.speed = 12;
          opp.hp = 70;
          playSfx("win");
          showToast(`TAKEDOWN! ${opp.name} +250`, 1700);
          if (ctx.postEvent && order.length > 1) {
            ctx.postEvent(`${me.name} knocked ${opp.name} off the road! 🏍️`);
          }
        } else {
          showToast(`POW! Hit ${opp.name} (-${dmg})`, 1000);
        }

        if (!opp.isBot) {
          const hitId = `${Date.now()}_${Math.random().toString(36).slice(2, 5)}`;
          ctx.setPath(`rr/hits/${hitId}`, {
            target: uid,
            by: my,
            byName: me.name,
            dmg,
            push: side * 0.32
          }).catch(() => {});
        }
      }
    });
    if (!hitSomeone) {
      addParticles(canvas.width * 0.5 + side * 48, canvas.height * 0.74, "rgba(252,248,243,0.7)", 4);
    }
  }

  function rankRacers() {
    return order
      .map((id) => racersState[id])
      .filter(Boolean)
      .sort((a, b) => {
        if (a.finishedAt && b.finishedAt) return a.finishedAt - b.finishedAt;
        if (a.finishedAt) return -1;
        if (b.finishedAt) return 1;
        return b.dist - a.dist;
      });
  }

  // ===== Build DOM =====
  const root = el("div", null, "rr-game");
  root.id = "rr-play-root";
  root.dataset.key = raceKey;

  const hud = el("div", null, "rr-hud");
  const posEl = el("span", "1st", "rr-hud-pill pos");
  const spdEl = el("span", "0 km/h", "rr-hud-pill");
  const hpWrap = el("div", null, "rr-meter-wrap");
  hpWrap.append(el("span", "HP", "rr-meter-lbl"));
  const hpBar = el("div", null, "rr-meter-fill hp");
  const hpTrack = el("div", null, "rr-meter-track");
  hpTrack.append(hpBar);
  hpWrap.append(hpTrack);

  const nitWrap = el("div", null, "rr-meter-wrap");
  nitWrap.append(el("span", "NITRO", "rr-meter-lbl"));
  const nitBar = el("div", null, "rr-meter-fill nitro");
  const nitTrack = el("div", null, "rr-meter-track");
  nitTrack.append(nitBar);
  nitWrap.append(nitTrack);

  const koEl = el("span", "KO: 0", "rr-hud-pill ko");
  hud.append(posEl, spdEl, hpWrap, nitWrap, koEl);
  root.append(hud);

  const progTrack = el("div", null, "rr-progress-track");
  const progMarkers = {};
  order.forEach((uid) => {
    const r = racersState[uid];
    const dot = el("span", "", "rr-prog-dot" + (uid === my ? " is-me" : ""));
    dot.style.backgroundColor = BIKE_COLORS[r.colorIdx].body;
    dot.title = r.name;
    progMarkers[uid] = dot;
    progTrack.append(dot);
  });
  root.append(progTrack);

  const canvasWrap = el("div", null, "rr-canvas-wrap");
  const canvas = document.createElement("canvas");
  canvas.className = "rr-canvas";
  canvas.width = 640;
  canvas.height = 400;
  canvas.setAttribute("aria-label", "Road Rash highway race");
  const c = canvas.getContext("2d");

  const resultsOverlay = el("div", null, "rr-overlay");
  resultsOverlay.hidden = true;
  canvasWrap.append(canvas, resultsOverlay);
  root.append(canvasWrap);

  // Touch / Mouse Arcade Controls
  const ctrlRow = el("div", null, "rr-controls");
  const bindHold = (btn, prop) => {
    const on = (e) => { e.preventDefault(); touch[prop] = true; btn.classList.add("on"); };
    const off = () => { touch[prop] = false; btn.classList.remove("on"); };
    btn.addEventListener("pointerdown", on);
    btn.addEventListener("pointerup", off);
    btn.addEventListener("pointerleave", off);
    btn.addEventListener("pointercancel", off);
  };
  const steerGroup = el("div", null, "rr-btn-group");
  const btnLeft = el("button", "◀", "rr-ctrl-btn steer");
  btnLeft.type = "button";
  btnLeft.setAttribute("aria-label", "Steer left");
  const btnRight = el("button", "▶", "rr-ctrl-btn steer");
  btnRight.type = "button";
  btnRight.setAttribute("aria-label", "Steer right");
  bindHold(btnLeft, "left");
  bindHold(btnRight, "right");
  steerGroup.append(btnLeft, btnRight);

  const actionGroup = el("div", null, "rr-btn-group");
  const btnPunch = el("button", "👊 L", "rr-ctrl-btn atk", () => triggerAttack(-1));
  btnPunch.type = "button";
  const btnKick = el("button", "🦵 R", "rr-ctrl-btn atk", () => triggerAttack(1));
  btnKick.type = "button";
  const btnNitro = el("button", "⚡", "rr-ctrl-btn nitro");
  btnNitro.type = "button";
  btnNitro.setAttribute("aria-label", "Nitro boost");
  bindHold(btnNitro, "nitro");
  actionGroup.append(btnPunch, btnKick, btnNitro);

  if (order.length > 1) {
    ctrlRow.append(steerGroup, actionGroup);
  } else {
    // Clean solo mode controls (brake + nitro, no useless punch buttons)
    const btnBrake = el("button", "Brake", "rr-ctrl-btn brake");
    btnBrake.type = "button";
    bindHold(btnBrake, "brake");
    actionGroup.textContent = "";
    actionGroup.append(btnBrake, btnNitro);
    ctrlRow.append(steerGroup, actionGroup);
  }
  root.append(ctrlRow);
  root.append(el("p", "Keys: ← / → steer · ↑ gas · ↓ brake · Shift nitro · Z / Space punch left · X kick right", "note center rr-hint"));

  container.append(root);

  function showResults() {
    if (!resultsOverlay.hidden) return;
    resultsOverlay.hidden = false;
    resultsOverlay.textContent = "";
    const ranked = rankRacers();
    const myRank = ranked.findIndex((r) => r.uid === my) + 1;
    const elapsedSec = me?.finishedAt ? Math.max(1, (me.finishedAt - rr.startAt) / 1000) : null;

    if (me && !finishSent) {
      finishSent = true;
    }
    if (elapsedSec && order.length === 1) {
      newBest = saveBestTime(elapsedSec);
    }

    const head = el("div", null, "rr-res-head");
    head.append(
      el("span", myRank === 1 ? "Victory!" : "Race Complete", "phase-tag"),
      el("h2", ranked[0] ? `${ranked[0].name} Won! 🏁` : "Finish!")
    );
    if (elapsedSec) {
      head.append(el("p", `Your time: ${formatClock(elapsedSec)}${newBest ? " (NEW BEST!)" : ""}`, "note center"));
    }
    resultsOverlay.append(head);

    const list = el("div", null, "rr-standings");
    ranked.forEach((r, idx) => {
      const row = el("div", null, "rr-st-row" + (r.uid === my ? " is-me" : "") + (idx === 0 ? " lead" : ""));
      const tStr = r.finishedAt ? `${((r.finishedAt - rr.startAt) / 1000).toFixed(1)}s` : `${Math.round((r.dist / course.length) * 100)}%`;
      row.append(
        el("span", `${idx + 1}.`, "rr-st-pos"),
        el("span", r.name + (r.isBot ? " (AI)" : ""), "rr-st-name"),
        el("span", `${r.takedowns} KO`, "rr-st-ko"),
        el("strong", tStr, "rr-st-time")
      );
      list.append(row);
    });
    resultsOverlay.append(list);

    const acts = el("div", null, "share-row");
    if (isHost) {
      const again = el("button", "Race Again", "btn go", () => playAgain(ctx));
      again.type = "button";
      acts.append(again);
    } else {
      acts.append(el("span", `Waiting for ${ctx.nameOf(room.host)} to restart…`, "note center"));
    }
    resultsOverlay.append(acts);
  }

  function stepPhysics(dt) {
    const now = Date.now();
    const racing = now >= rr.startAt;

    // Move traffic slightly forward along highway
    traffic.forEach((o) => {
      if (o.speed > 0 && racing) {
        o.z += o.speed * dt * 0.55;
        if (o.z > course.length + 120) {
          o.z -= course.length;
          o.passed = false;
        }
      }
    });

    if (racing && me && !me.finishedAt) {
      if (me.swingTimer > 0) me.swingTimer = Math.max(0, me.swingTimer - dt);
      if (me.wobble > 0) me.wobble = Math.max(0, me.wobble - dt);
      if (nearMissCooldown > 0) nearMissCooldown -= dt;

      if (me.stun > 0) {
        me.stun = Math.max(0, me.stun - dt);
        me.speed = Math.max(14, me.speed - 45 * dt);
      } else {
        const steerInput = (keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0);
        const curvePush = curveAt(course, me.dist) * (me.speed / maxSpeedBase) * 0.36;
        me.lane += (steerInput * 1.65 - curvePush) * dt;
        if (me.wobble > 0) me.lane += Math.sin(now * 0.04) * 0.35 * dt;

        // Off-road shoulder slows bike down
        const offRoad = Math.abs(me.lane) > 0.92;
        if (Math.abs(me.lane) > 1.25) me.lane = Math.sign(me.lane) * 1.25;

        const boosting = (keys.nitro || touch.nitro) && nitro > 2;
        if (boosting) nitro = Math.max(0, nitro - 34 * dt);
        else nitro = Math.min(100, nitro + 7 * dt);

        const braking = keys.down || touch.brake;
        const accel = keys.up || !braking;
        let targetMax = maxSpeedBase * (boosting ? 1.36 : 1) * (offRoad ? 0.62 : 1);
        if (braking) me.speed = Math.max(24, me.speed - 110 * dt);
        else if (accel) {
          const rate = boosting ? 95 : 52;
          if (me.speed < targetMax) me.speed = Math.min(targetMax, me.speed + rate * dt);
          else me.speed = Math.max(targetMax, me.speed - 42 * dt);
        }

        me.dist += me.speed * dt;
        me.hp = Math.min(100, me.hp + 2.2 * dt);

        // Traffic / hazards collisions & near-misses
        traffic.forEach((o) => {
          const dz = o.z - me.dist;
          if (dz > -6 && dz < 8) {
            const dl = Math.abs(o.lane - me.lane);
            if (o.kind === "boost" && dl < 0.24 && !o.passed) {
              o.passed = true;
              nitro = Math.min(100, nitro + 35);
              me.speed = Math.min(maxSpeedBase * 1.42, me.speed + 32);
              me.score += 100;
              playSfx("turn");
              showToast("BOOST PAD! +100", 900);
            } else if (o.kind === "oil" && dl < 0.2 && !o.passed) {
              o.passed = true;
              me.wobble = 0.85;
              me.speed *= 0.72;
              playSfx("buzz");
              showToast("OIL SLICK!", 900);
            } else if ((o.kind === "car" || o.kind === "bus") && dl < (o.kind === "bus" ? 0.27 : 0.21) && !o.passed) {
              o.passed = true;
              const dmg = Math.round((o.kind === "bus" ? 32 : 22) * diffCfg.dmgScale);
              me.hp = Math.max(0, me.hp - dmg);
              me.speed *= 0.42;
              me.wobble = 0.6;
              shakeTimer = 0.28;
              addParticles(canvas.width * 0.5, canvas.height * 0.72, "#F69176", 16);
              playSfx("buzz");
              if (me.hp <= 0) {
                me.stun = 1.6;
                me.hp = 65;
                showToast("CRASH! Respawning…", 1500);
              } else {
                showToast(`CRASH! -${dmg} HP`, 1000);
              }
            } else if ((o.kind === "car" || o.kind === "bus") && dl < 0.42 && !o.passed && nearMissCooldown <= 0 && me.speed > 75) {
              o.passed = true;
              nearMissCooldown = 0.5;
              nitro = Math.min(100, nitro + 12);
              me.score += 50;
              playSfx("pop");
              showToast("NEAR MISS! +50", 800);
            }
          }
        });

        // Progress checkpoints for longer races
        const pctNow = me.dist / course.length;
        [
          [0.25, "25% · CHECKPOINT!"],
          [0.5, "50% · HALFWAY! +25 NITRO"],
          [0.75, "75% · CHECKPOINT!"],
          [0.9, "FINAL STRETCH!"]
        ].forEach(([mark, label]) => {
          if (pctNow >= mark && !checkpointsHit.has(mark)) {
            checkpointsHit.add(mark);
            if (mark === 0.5) nitro = Math.min(100, nitro + 25);
            playSfx("turn");
            showToast(label, 1400);
          }
        });

        // Finish check
        if (me.dist >= course.length && !me.finishedAt) {
          me.dist = course.length;
          me.finishedAt = Date.now();
          finishSent = true;
          const ranked = rankRacers();
          const rank = ranked.findIndex((r) => r.uid === my) + 1;
          const score = me.score + Math.max(100, 1000 - (rank - 1) * 180);
          playSfx(rank === 1 ? "win" : "turn");
          recordGamePlay("roadrash");
          recordGameResult("roadrash", { won: rank === 1, score });
          if (rank === 1 && !rr.winnerId) {
            ctx.updateRoom({ "rr/winnerId": my, winner: me.name, [`rr/racers/${my}`]: serializeRacer(me) });
            if (ctx.postEvent && order.length > 1) ctx.postEvent(`${me.name} won Road Rash! 🏆`);
            if (ctx.recordWin) ctx.recordWin([my], { [my]: 30 });
          } else {
            ctx.setPath(`rr/racers/${my}`, serializeRacer(me));
          }
          showResults();
        }
      }
    }

    // Host drives AI bikers smoothly
    if (isHost && racing) {
      order.forEach((uid) => {
        const b = racersState[uid];
        if (!b || !b.isBot || b.finishedAt) return;
        if (b.stun > 0) {
          b.stun = Math.max(0, b.stun - dt);
          b.speed = Math.max(16, b.speed - 35 * dt);
          return;
        }
        if (b.wobble > 0) b.wobble = Math.max(0, b.wobble - dt);
        const targetSpd = maxSpeedBase * diffCfg.aiSpeed * (0.94 + Math.sin(b.colorIdx * 3 + b.dist * 0.01) * 0.09);
        b.speed += (targetSpd - b.speed) * Math.min(1, dt * 1.4);
        b.dist += b.speed * dt;
        // Gentle lane weaving away from traffic ahead
        let steer = 0;
        for (const o of traffic) {
          const dz = o.z - b.dist;
          if (dz > 5 && dz < 65 && (o.kind === "car" || o.kind === "bus" || o.kind === "oil")) {
            if (Math.abs(o.lane - b.lane) < 0.25) {
              steer = o.lane > 0 ? -1 : 1;
              break;
            }
          }
        }
        b.lane = Math.max(-0.85, Math.min(0.85, b.lane + steer * 1.1 * dt));
        if (b.dist >= course.length) {
          b.dist = course.length;
          b.finishedAt = Date.now();
          if (!rr.winnerId && !racersState[my]?.finishedAt) {
            ctx.updateRoom({ "rr/winnerId": uid, winner: b.name });
            if (ctx.postEvent && order.length > 1) ctx.postEvent(`${b.name} won Road Rash! 🏆`);
          }
        }
      });
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      if (p.life <= 0) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 420 * dt;
    }

    if (shakeTimer > 0) shakeTimer = Math.max(0, shakeTimer - dt);

    // Sync throttled racer positions to Firebase (~180ms)
    if (now - lastSyncAt > 180 && (me || isHost)) {
      lastSyncAt = now;
      if (order.length > 1) {
        const up = {};
        if (me && !me.finishedAt) up[`rr/racers/${my}`] = serializeRacer(me);
        if (isHost) {
          order.forEach((uid) => {
            if (racersState[uid]?.isBot) up[`rr/racers/${uid}`] = serializeRacer(racersState[uid]);
          });
        }
        if (Object.keys(up).length) ctx.updateRoom(up).catch(() => {});
      }
    }
  }

  function serializeRacer(r) {
    return {
      uid: r.uid,
      name: r.name,
      isBot: r.isBot,
      colorIdx: r.colorIdx,
      dist: Math.round(r.dist * 10) / 10,
      lane: Math.round(r.lane * 100) / 100,
      speed: Math.round(r.speed),
      hp: Math.round(r.hp),
      takedowns: r.takedowns,
      finishedAt: r.finishedAt || null,
      score: Math.round(r.score)
    };
  }

  function drawScene() {
    if (!c) return;
    const W = canvas.width;
    const H = canvas.height;
    const horizon = H * 0.38;
    const camZ = me ? me.dist : (rankRacers()[0]?.dist || 0);
    const camLane = me ? me.lane : 0;
    const curCurve = curveAt(course, camZ);

    c.save();
    if (shakeTimer > 0) {
      c.translate((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 7);
    }

    // Sky gradient
    const skyGrad = c.createLinearGradient(0, 0, 0, horizon);
    skyGrad.addColorStop(0, trackCfg.skyTop);
    skyGrad.addColorStop(1, trackCfg.skyBot);
    c.fillStyle = skyGrad;
    c.fillRect(0, 0, W, horizon + 4);

    // Sun / Moon
    c.beginPath();
    c.arc(W * 0.5 - curCurve * 65, horizon - 38, 46, 0, Math.PI * 2);
    c.fillStyle = trackCfg.sun;
    c.fill();

    // Parallax Hills
    c.fillStyle = trackCfg.hillFar;
    c.beginPath();
    c.moveTo(0, horizon);
    for (let x = 0; x <= W; x += 64) {
      c.lineTo(x, horizon - 26 - Math.sin((x + camZ * 0.15) * 0.012) * 18);
    }
    c.lineTo(W, horizon + 4);
    c.closePath();
    c.fill();

    c.fillStyle = trackCfg.hillNear;
    c.beginPath();
    c.moveTo(0, horizon + 2);
    for (let x = 0; x <= W; x += 50) {
      c.lineTo(x, horizon - 12 - Math.cos((x + camZ * 0.35) * 0.016) * 12);
    }
    c.lineTo(W, horizon + 6);
    c.closePath();
    c.fill();

    // Road strips (bottom -> horizon pseudo-3D projection)
    const strips = 54;
    const viewDist = 180;
    const roadBottomHalf = W * 0.44;
    const roadTopHalf = W * 0.055;

    for (let i = 0; i < strips; i++) {
      const t0 = i / strips;
      const t1 = (i + 1) / strips;
      const y0 = horizon + (H - horizon) * Math.pow(t0, 1.55);
      const y1 = horizon + (H - horizon) * Math.pow(t1, 1.55);
      const z0 = camZ + viewDist * (1 - t0);
      const band = Math.floor(z0 / 16) % 2 === 0;

      // Ground
      c.fillStyle = band ? trackCfg.grassA : trackCfg.grassB;
      c.fillRect(0, y0, W, Math.max(2, y1 - y0 + 1));

      const curveShift0 = curCurve * Math.pow(1 - t0, 2) * 95;
      const curveShift1 = curCurve * Math.pow(1 - t1, 2) * 95;
      const cx0 = W * 0.5 + curveShift0 - camLane * t0 * 145;
      const cx1 = W * 0.5 + curveShift1 - camLane * t1 * 145;
      const hw0 = roadTopHalf + (roadBottomHalf - roadTopHalf) * t0;
      const hw1 = roadTopHalf + (roadBottomHalf - roadTopHalf) * t1;

      // Curbs
      const cb0 = Math.max(3, hw0 * 0.09);
      const cb1 = Math.max(3, hw1 * 0.09);
      c.fillStyle = band ? trackCfg.curbA : trackCfg.curbB;
      quad(c, cx0 - hw0 - cb0, y0, cx0 + hw0 + cb0, y0, cx1 + hw1 + cb1, y1 + 1, cx1 - hw1 - cb1, y1 + 1);

      // Asphalt
      c.fillStyle = band ? trackCfg.roadA : trackCfg.roadB;
      quad(c, cx0 - hw0, y0, cx0 + hw0, y0, cx1 + hw1, y1 + 1, cx1 - hw1, y1 + 1);

      // Dashed Lane Stripes
      if (band) {
        c.fillStyle = trackCfg.stripe;
        [-0.36, 0.36].forEach((lf) => {
          const sw0 = Math.max(1.5, 4 * t0);
          const sw1 = Math.max(1.5, 4 * t1);
          quad(
            c,
            cx0 + lf * hw0 - sw0, y0,
            cx0 + lf * hw0 + sw0, y0,
            cx1 + lf * hw1 + sw1, y1 + 1,
            cx1 + lf * hw1 - sw1, y1 + 1
          );
        });
      }

      // Roadside scenery props every 40m
      if (i % 5 === 0 && t0 > 0.08 && t0 < 0.94) {
        const sc = 0.3 + t0 * 0.95;
        drawProp(c, cx0 - hw0 - cb0 - 26 * sc, y0, sc, trackCfg.propType);
        drawProp(c, cx0 + hw0 + cb0 + 26 * sc, y0, sc, trackCfg.propType);
      }
    }

    // Finish Banner projection
    const fDz = course.length - camZ;
    if (fDz > 2 && fDz < viewDist) {
      const p = 1 - fDz / viewDist;
      const y = horizon + (H - horizon) * Math.pow(p, 1.55);
      const cx = W * 0.5 + curCurve * Math.pow(1 - p, 2) * 95 - camLane * p * 145;
      const hw = roadTopHalf + (roadBottomHalf - roadTopHalf) * p;
      const sq = Math.max(4, hw * 0.12);
      for (let k = -8; k < 8; k++) {
        c.fillStyle = k % 2 === 0 ? "#FCF8F3" : "#223E5B";
        c.fillRect(cx + (k / 8) * hw, y - sq, hw / 8 + 1, sq);
      }
    }

    // Collect renderables sorted far -> near
    const sprites = [];
    traffic.forEach((o) => {
      const dz = o.z - camZ;
      if (dz > 2 && dz < viewDist) sprites.push({ z: dz, type: "traffic", o });
    });
    order.forEach((uid) => {
      if (uid === my) return;
      const r = racersState[uid];
      const dz = r.dist - camZ;
      if (dz > -6 && dz < viewDist) sprites.push({ z: dz, type: "rival", r });
    });
    sprites.sort((a, b) => b.z - a.z);

    sprites.forEach((sp) => {
      const p = Math.max(0.02, Math.min(1.08, 1 - sp.z / viewDist));
      const y = horizon + (H - horizon) * Math.pow(Math.min(1, p), 1.55);
      const cx = W * 0.5 + curCurve * Math.pow(1 - Math.min(1, p), 2) * 95 - camLane * p * 145;
      const hw = roadTopHalf + (roadBottomHalf - roadTopHalf) * p;
      const sx = cx + (sp.type === "traffic" ? sp.o.lane : sp.r.lane) * hw;
      const sc = 0.28 + p * 0.96;

      if (sp.type === "traffic") {
        drawTrafficObject(c, sx, y, sc, sp.o);
      } else {
        drawBike(c, sx, y, sc, BIKE_COLORS[sp.r.colorIdx], 0, 0, sp.r.wobble > 0);
        // Floating rival name tag (only when clearly ahead so it never overlaps player helmet)
        if (sp.z > 8 && sc > 0.42) {
          c.font = `700 ${Math.round(11 * sc)}px Plus Jakarta Sans, sans-serif`;
          c.textAlign = "center";
          c.fillStyle = "rgba(34, 62, 91, 0.84)";
          const lbl = sp.r.name.slice(0, 10);
          const tw = c.measureText(lbl).width + 10;
          c.beginPath();
          c.roundRect(sx - tw / 2, y - 62 * sc, tw, 17 * sc, 8);
          c.fill();
          c.fillStyle = "#FCF8F3";
          c.fillText(lbl, sx, y - 50 * sc);
        }
      }
    });

    // Player Bike (foreground)
    if (me) {
      const lean = ((keys.right || touch.right ? 1 : 0) - (keys.left || touch.left ? 1 : 0)) * 0.2;
      drawBike(c, W * 0.5, H - 46, 1.24, BIKE_COLORS[me.colorIdx], lean, me.swingTimer > 0 ? me.swingSide : 0, me.wobble > 0 || me.stun > 0);
    }

    // Particles
    particles.forEach((p) => {
      c.globalAlpha = Math.max(0, p.life / p.maxLife);
      c.fillStyle = p.color;
      c.beginPath();
      c.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      c.fill();
    });
    c.globalAlpha = 1;

    // Countdown banner or Action Toast
    const cd = Math.ceil((rr.startAt - Date.now()) / 1000);
    if (cd > 0) {
      c.fillStyle = "rgba(18, 30, 43, 0.45)";
      c.fillRect(0, 0, W, H);
      c.font = "800 84px Plus Jakarta Sans, sans-serif";
      c.textAlign = "center";
      c.fillStyle = "#FCF8F3";
      c.fillText(String(cd), W / 2, H / 2 + 24);
    } else if (bannerText && performance.now() < bannerUntil) {
      c.font = "800 20px Plus Jakarta Sans, sans-serif";
      c.textAlign = "center";
      const tw = c.measureText(bannerText).width + 28;
      c.fillStyle = "rgba(34, 62, 91, 0.9)";
      c.beginPath();
      c.roundRect(W / 2 - tw / 2, 18, tw, 36, 999);
      c.fill();
      c.fillStyle = "#FCF8F3";
      c.fillText(bannerText, W / 2, 43);
    }

    c.restore();
  }

  function updateHud() {
    const ranked = rankRacers();
    const myRank = Math.max(1, ranked.findIndex((r) => r.uid === my) + 1);
    const suf = ["th", "st", "nd", "rd"];
    const ord = myRank + (suf[myRank] || "th");
    posEl.textContent = `${ord} / ${order.length}`;
    spdEl.textContent = `${Math.round((me?.speed || 0) * 1.45)} km/h`;
    hpBar.style.width = `${Math.max(0, Math.min(100, me?.hp || 0))}%`;
    nitBar.style.width = `${Math.max(0, Math.min(100, nitro))}%`;
    koEl.textContent = `KO: ${me?.takedowns || 0}`;
    order.forEach((uid) => {
      const dot = progMarkers[uid];
      if (!dot) return;
      const pct = Math.max(0, Math.min(100, ((racersState[uid]?.dist || 0) / course.length) * 100));
      dot.style.left = `${pct}%`;
    });
  }

  function loop(ts) {
    if (disposed) return;
    if (!lastTs) lastTs = ts;
    const rawDt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;

    if (hitStop > 0) {
      hitStop -= rawDt;
    } else {
      stepPhysics(rawDt);
    }
    drawScene();
    updateHud();
    rafId = requestAnimationFrame(loop);
  }

  const onKeyDown = (e) => {
    const k = e.key;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(k)) e.preventDefault();
    if (k === "ArrowLeft" || k === "a" || k === "A") keys.left = true;
    if (k === "ArrowRight" || k === "d" || k === "D") keys.right = true;
    if (k === "ArrowUp" || k === "w" || k === "W") keys.up = true;
    if (k === "ArrowDown" || k === "s" || k === "S") keys.down = true;
    if (k === "Shift") keys.nitro = true;
    if (!e.repeat && (k === " " || k === "z" || k === "Z")) triggerAttack(-1);
    if (!e.repeat && (k === "x" || k === "X")) triggerAttack(1);
  };
  const onKeyUp = (e) => {
    const k = e.key;
    if (k === "ArrowLeft" || k === "a" || k === "A") keys.left = false;
    if (k === "ArrowRight" || k === "d" || k === "D") keys.right = false;
    if (k === "ArrowUp" || k === "w" || k === "W") keys.up = false;
    if (k === "ArrowDown" || k === "s" || k === "S") keys.down = false;
    if (k === "Shift") keys.nitro = false;
  };
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  activeCleanup = () => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener("keydown", onKeyDown);
    window.removeEventListener("keyup", onKeyUp);
    if (window.__rrSyncHook === updateRemoteSnapshot) window.__rrSyncHook = null;
  };

  if (me?.finishedAt) showResults();
  drawScene();
  updateHud();
  rafId = requestAnimationFrame(loop);
}

function quad(ctx, x1, y1, x2, y2, x3, y3, x4, y4) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

function drawProp(c, x, y, sc, type) {
  if (type === "palm") {
    c.fillStyle = "#8C6344";
    c.fillRect(x - 3 * sc, y - 34 * sc, 6 * sc, 34 * sc);
    c.fillStyle = "#2D9E72";
    c.beginPath();
    c.arc(x, y - 36 * sc, 13 * sc, 0, Math.PI * 2);
    c.fill();
  } else if (type === "tower") {
    c.fillStyle = "#7D95AB";
    c.fillRect(x - 10 * sc, y - 50 * sc, 20 * sc, 50 * sc);
    c.fillStyle = "#FCF8F3";
    c.fillRect(x - 6 * sc, y - 40 * sc, 5 * sc, 6 * sc);
    c.fillRect(x + 2 * sc, y - 28 * sc, 5 * sc, 6 * sc);
  } else {
    c.fillStyle = "#3A5A78";
    c.fillRect(x - 2 * sc, y - 40 * sc, 4 * sc, 40 * sc);
    c.fillStyle = "#F2C066";
    c.beginPath();
    c.arc(x, y - 42 * sc, 6 * sc, 0, Math.PI * 2);
    c.fill();
  }
}

function drawTrafficObject(c, x, y, sc, o) {
  if (o.kind === "boost") {
    const w = 44 * sc;
    const h = 14 * sc;
    c.fillStyle = "#F2C066";
    c.beginPath();
    c.roundRect(x - w / 2, y - h, w, h, 4);
    c.fill();
    c.fillStyle = "#223E5B";
    c.font = `800 ${Math.round(12 * sc)}px sans-serif`;
    c.textAlign = "center";
    c.fillText("»", x, y - 2 * sc);
    return;
  }
  if (o.kind === "oil") {
    c.fillStyle = "rgba(18, 28, 38, 0.85)";
    c.beginPath();
    c.ellipse(x, y - 3 * sc, 22 * sc, 7 * sc, 0, 0, Math.PI * 2);
    c.fill();
    return;
  }
  const isBus = o.kind === "bus";
  const w = (isBus ? 54 : 46) * sc;
  const h = (isBus ? 54 : 30) * sc;
  // Shadow
  c.fillStyle = "rgba(0,0,0,0.28)";
  c.beginPath();
  c.ellipse(x, y, w * 0.52, 6 * sc, 0, 0, Math.PI * 2);
  c.fill();
  // Body
  c.fillStyle = o.color;
  c.strokeStyle = "#223E5B";
  c.lineWidth = Math.max(1.2, 2.2 * sc);
  c.beginPath();
  c.roundRect(x - w / 2, y - h, w, h, 7 * sc);
  c.fill();
  c.stroke();
  // Rear window
  c.fillStyle = "#223E5B";
  c.fillRect(x - w * 0.36, y - h + 6 * sc, w * 0.72, h * 0.34);
  // Taillights
  c.fillStyle = "#D95944";
  c.fillRect(x - w * 0.42, y - 9 * sc, 8 * sc, 4 * sc);
  c.fillRect(x + w * 0.42 - 8 * sc, y - 9 * sc, 8 * sc, 4 * sc);
}

function drawBike(c, x, y, sc, palette, lean = 0, swingSide = 0, wobbling = false) {
  c.save();
  c.translate(x, y);
  c.rotate(lean + (wobbling ? Math.sin(Date.now() * 0.05) * 0.25 : 0));

  // Ground shadow
  c.fillStyle = "rgba(0, 0, 0, 0.32)";
  c.beginPath();
  c.ellipse(0, 2, 16 * sc, 6 * sc, 0, 0, Math.PI * 2);
  c.fill();

  // Rear tire
  c.fillStyle = "#121E2B";
  c.beginPath();
  c.roundRect(-6 * sc, -18 * sc, 12 * sc, 20 * sc, 5 * sc);
  c.fill();

  // Bike fairing
  c.fillStyle = palette.body;
  c.strokeStyle = "#223E5B";
  c.lineWidth = Math.max(1.2, 2 * sc);
  c.beginPath();
  c.roundRect(-11 * sc, -30 * sc, 22 * sc, 22 * sc, 8 * sc);
  c.fill();
  c.stroke();

  // Rider torso
  c.fillStyle = palette.accent;
  c.beginPath();
  c.roundRect(-10 * sc, -43 * sc, 20 * sc, 18 * sc, 7 * sc);
  c.fill();

  // Punch / Kick arm swing animation!
  if (swingSide !== 0) {
    c.strokeStyle = palette.helmet;
    c.lineWidth = 6 * sc;
    c.lineCap = "round";
    c.beginPath();
    c.moveTo(swingSide * 8 * sc, -34 * sc);
    c.lineTo(swingSide * 28 * sc, -32 * sc);
    c.stroke();
    c.fillStyle = "#F2C066";
    c.beginPath();
    c.arc(swingSide * 30 * sc, -32 * sc, 6 * sc, 0, Math.PI * 2);
    c.fill();
  }

  // Handlebars
  c.strokeStyle = "#FCF8F3";
  c.lineWidth = 3 * sc;
  c.lineCap = "round";
  c.beginPath();
  c.moveTo(-16 * sc, -26 * sc);
  c.lineTo(16 * sc, -26 * sc);
  c.stroke();

  // Helmet
  c.fillStyle = palette.helmet;
  c.strokeStyle = "#223E5B";
  c.lineWidth = Math.max(1.2, 2 * sc);
  c.beginPath();
  c.arc(0, -48 * sc, 9 * sc, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  // Taillight glow
  c.fillStyle = "#FF6B57";
  c.fillRect(-5 * sc, -13 * sc, 10 * sc, 3 * sc);

  c.restore();
}
