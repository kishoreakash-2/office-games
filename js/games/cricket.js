import { el, optionChips } from "../utils.js";
import { playSfx } from "../sound.js";
import { isBotId } from "../bots.js";

const CR_ART = "./assets/cricket_card.svg";

export const LINES = [
  { id: "off", label: "Off Side", x: 0.7 },
  { id: "middle", label: "Middle", x: 0.5 },
  { id: "leg", label: "Leg Side", x: 0.3 }
];

export const LENGTHS = [
  { id: "yorker", label: "Yorker", desc: "Full & deadly at stumps" },
  { id: "good", label: "Good", desc: "Balanced seam delivery" },
  { id: "bouncer", label: "Short", desc: "Bounces high, loft risk" },
  { id: "spin", label: "Spin / Slow", desc: "Tricks early swings" }
];

export const ZONES = [
  { id: "off", label: "Off Side" },
  { id: "straight", label: "Straight" },
  { id: "leg", label: "Leg Side" }
];

export const SHOTS = [
  { id: "defend", label: "Defend", desc: "Safe block · 0–1" },
  { id: "drive", label: "Drive", desc: "Gap shot · 1–4" },
  { id: "loft", label: "Loft (6!)", desc: "High risk · 4, 6 or Catch" }
];

export const meta = {
  id: "cricket",
  name: "Turf Cricket",
  tag: "Box Cricket Arena",
  shortDesc: "Real-time batting, bowling & fielding! Everyone bats and bowls, bowlers rotate every over, and fielders dive for catches.",
  cover: CR_ART,
  minPlayers: 2,
  maxPlayers: 8,
  supportsBots: true,
  accent: "#2D9E72",
  icon: `<circle cx="17" cy="7" r="3"/><path d="M5 19l9-9M8 10l6 6"/><path d="M3 21l3-3"/>`,
  rules: [
    "With 5 players: 1 bats, 1 bowls, and 3 field! Every player gets a full turn to bat AND bowlers rotate automatically after every over (6 balls).",
    "Match length: choose 1, 3, or 5 overs per batter (wickets scale: 1W / 2W / 3W).",
    "Bowler picks Line (Off / Middle / Leg) + Length (Yorker / Good / Short / Spin) + Speed.",
    "Batter picks Shot Direction, Intent (Defend / Drive / Loft), and times the moving Swing Bar!",
    "Fielders actively guard zones (Off / Straight / Leg) and jump in for Diving Catches & Boundary Stops when a ball is hit!"
  ],
  defaultOptions: {
    overs: 1
  }
};

let timerRaf = null;
let autoAdvanceTimer = null;
let animRaf = null;
let timingPos = 0.5;
let timingDir = 1;
let draftLine = "middle";
let draftLength = "good";
let draftSpeed = 120;
let draftDir = "straight";
let draftShot = "drive";
let draftFieldZone = "straight";
let lastTimingKey = "";

export function cleanup() {
  if (timerRaf) { cancelAnimationFrame(timerRaf); timerRaf = null; }
  if (animRaf) { cancelAnimationFrame(animRaf); animRaf = null; }
  if (autoAdvanceTimer) { clearTimeout(autoAdvanceTimer); autoAdvanceTimer = null; }
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Match overs",
      [1, 3, 5].map((n) => ({ value: n, label: `${n} Over${n === 1 ? "" : "s"}` })),
      Number(opts.overs || 1),
      (v) => onChange({ overs: v })
    )
  );
  return wrap;
}

export function getWicketsForOvers(overs) {
  if (overs <= 1) return 1;
  if (overs <= 3) return 2;
  return 3;
}

export function nextBowlerFor(order, batterId, overIndex) {
  const n = (order || []).length;
  if (n <= 1) return batterId;
  const bi = Math.max(0, order.indexOf(batterId));
  const offset = (overIndex % (n - 1)) + 1;
  return order[(bi + offset) % n];
}

export function getFielders(order, batterId, bowlerId) {
  return (order || []).filter((id) => id !== batterId && id !== bowlerId);
}

export function createInitialState(playerIds, overs = 1, nameOf = (id) => id) {
  const order = playerIds.slice();
  const safeOvers = [1, 3, 5].includes(Number(overs)) ? Number(overs) : 1;
  const maxWickets = getWicketsForOvers(safeOvers);
  const stats = {};
  order.forEach((id) => {
    stats[id] = {
      runs: 0,
      balls: 0,
      fours: 0,
      sixes: 0,
      out: false,
      bowlBalls: 0,
      bowlRuns: 0,
      bowlWickets: 0,
      catches: 0,
      saves: 0
    };
  });

  const batter = order[0];
  const bowler = nextBowlerFor(order, batter, 0);
  const fieldZones = {};
  getFielders(order, batter, bowler).forEach((fid, idx) => {
    fieldZones[fid] = ZONES[idx % ZONES.length].id;
  });

  return {
    matchId: Date.now(),
    order,
    overs: safeOvers,
    maxWickets,
    inningIdx: 0,
    overIdx: 0,
    ballInOver: 0,
    batter,
    bowler,
    inningRuns: 0,
    inningWickets: 0,
    thisOver: [],
    step: "bowl", // "bowl" | "bat" | "field" | "result" | "over"
    delivery: null,
    shot: null,
    pendingHit: null,
    fieldZones,
    fieldVotes: {},
    lastResult: null,
    stats,
    winnerId: null,
    log: `${nameOf(batter)} opens batting! ${nameOf(bowler)} has the new ball.`
  };
}

export function start(ctx) {
  const { playerIds, room, nameOf } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Turf Cricket.`);
    return;
  }
  const overs = Number(room.options?.overs || 1);
  const cr = createInitialState(playerIds, overs, nameOf);
  ctx.setMsg("");
  ctx.updateRoom({ phase: "play", winner: null, cr });
}

export function playAgain(ctx) {
  cleanup();
  ctx.updateRoom({ phase: "lobby", cr: null, winner: null, log: "" });
}

export function getTurnInfo(room) {
  const cr = room?.cr;
  if (!cr || room.phase !== "play" || cr.step === "over" || cr.step === "result") return null;
  if (cr.step === "bowl") {
    return { playerId: cr.bowler, key: `cr:${cr.inningIdx}:${cr.overIdx}:${cr.ballInOver}:bowl`, label: "Your turn to bowl!" };
  }
  if (cr.step === "bat") {
    return { playerId: cr.batter, key: `cr:${cr.inningIdx}:${cr.overIdx}:${cr.ballInOver}:bat`, label: "Your turn to bat!" };
  }
  if (cr.step === "field") {
    const fielders = getFielders(cr.order, cr.batter, cr.bowler);
    const waiting = fielders.find((fid) => !cr.fieldVotes?.[fid]);
    if (waiting) {
      return { playerId: waiting, key: `cr:${cr.inningIdx}:${cr.overIdx}:${cr.ballInOver}:field:${waiting}`, label: "Field the ball!" };
    }
  }
  return null;
}

export function timingGrade(pos) {
  const dist = Math.abs(Number(pos) - 0.5);
  if (dist <= 0.11) return "perfect";
  if (dist <= 0.25) return "good";
  return "poor";
}

export function evaluateShot(delivery, shot, rng = Math.random) {
  const grade = timingGrade(shot.timing);
  const lineMatch =
    (delivery.line === "off" && shot.dir === "off") ||
    (delivery.line === "leg" && shot.dir === "leg") ||
    (delivery.line === "middle" && shot.dir === "straight");
  const speedPenalty = delivery.speed >= 132 ? 0.08 : 0;
  const spinPenalty = delivery.length === "spin" && grade === "poor" ? 0.12 : 0;

  // Defend shot: very safe
  if (shot.intent === "defend") {
    if (delivery.length === "yorker" && grade === "poor" && rng() < 0.22) {
      return { kind: "bowled", runs: 0, zone: shot.dir, label: "BOWLED!", needsField: false };
    }
    const r = grade === "perfect" && rng() < 0.55 ? 1 : 0;
    return { kind: r > 0 ? "run" : "dot", runs: r, zone: shot.dir, label: r > 0 ? "1 RUN" : "DOT", needsField: false };
  }

  // Drive shot
  if (shot.intent === "drive") {
    if (delivery.length === "yorker" && delivery.line === "middle" && grade === "poor" && rng() < 0.48 + speedPenalty) {
      return { kind: "bowled", runs: 0, zone: shot.dir, label: "BOWLED!", needsField: false };
    }
    if (grade === "perfect") {
      if (lineMatch && rng() < 0.58) {
        return { kind: "four", runs: 4, zone: shot.dir, label: "FOUR!", needsField: false };
      }
      return { kind: "ground", runs: rng() < 0.5 ? 2 : 3, zone: shot.dir, label: "INTO THE GAP", needsField: true, aerial: false };
    }
    if (grade === "good") {
      if (rng() < 0.28 && lineMatch) {
        return { kind: "four", runs: 4, zone: shot.dir, label: "FOUR!", needsField: false };
      }
      return { kind: "ground", runs: rng() < 0.6 ? 2 : 1, zone: shot.dir, label: "FIELDERS CHASING", needsField: true, aerial: false };
    }
    // Poor drive
    if (rng() < 0.24 + spinPenalty) {
      return { kind: "catch", runs: 1, zone: shot.dir, label: "EDGE! IN THE AIR", needsField: true, aerial: true };
    }
    return { kind: "ground", runs: rng() < 0.5 ? 1 : 0, zone: shot.dir, label: "OFF THE EDGE", needsField: false };
  }

  // Loft shot (Big Six or High Risk!)
  if (delivery.length === "yorker" && grade === "poor" && rng() < 0.58 + speedPenalty) {
    return { kind: "bowled", runs: 0, zone: shot.dir, label: "BOWLED!", needsField: false };
  }
  if (grade === "perfect") {
    if (rng() < (lineMatch ? 0.68 : 0.48)) {
      return { kind: "six", runs: 6, zone: shot.dir, label: "SIX! HUGE HIT", needsField: false };
    }
    return { kind: "four", runs: 4, zone: shot.dir, label: "FOUR!", needsField: false };
  }
  if (grade === "good") {
    const r = rng();
    if (r < 0.34) return { kind: "six", runs: 6, zone: shot.dir, label: "SIX!", needsField: false };
    if (r < 0.66) return { kind: "four", runs: 4, zone: shot.dir, label: "FOUR!", needsField: false };
    return { kind: "catch", runs: 2, zone: shot.dir, label: "SKIED! CATCH CHANCE", needsField: true, aerial: true };
  }
  // Poor loft
  if (rng() < 0.72 + spinPenalty) {
    return { kind: "catch", runs: 1, zone: shot.dir, label: "HIGH IN THE AIR!", needsField: true, aerial: true };
  }
  return { kind: "bowled", runs: 0, zone: shot.dir, label: "CLEAN BOWLED!", needsField: false };
}

export function resolveFielding(pendingHit, fieldVotes = {}, fieldZones = {}, fielders = [], nameOf = (id) => id, rng = Math.random) {
  const zone = pendingHit.zone;
  const covering = fielders.filter((fid) => (fieldVotes[fid]?.zone || fieldZones[fid]) === zone);
  const diving = covering.filter((fid) => fieldVotes[fid]?.action === "dive");

  if (pendingHit.aerial) {
    if (diving.length) {
      const hero = diving[0];
      if (rng() < 0.72) {
        return { kind: "caught", runs: 0, zone, by: hero, label: `CAUGHT BY ${nameOf(hero).toUpperCase()}!` };
      }
      return { kind: "run", runs: Math.max(1, pendingHit.runs), zone, by: hero, label: `DROPPED! +${Math.max(1, pendingHit.runs)}` };
    }
    if (covering.length) {
      const hero = covering[0];
      if (rng() < 0.45) {
        return { kind: "caught", runs: 0, zone, by: hero, label: `CAUGHT BY ${nameOf(hero).toUpperCase()}!` };
      }
      return { kind: "run", runs: 1, zone, by: hero, saved: true, label: `GREAT STOP BY ${nameOf(hero).toUpperCase()}! (1)` };
    }
    const r = Math.min(4, pendingHit.runs + 1);
    return { kind: r === 4 ? "four" : "run", runs: r, zone, label: r === 4 ? "DROPPED & FOUR!" : `${r} RUNS` };
  }

  // Ground hit into gap
  if (covering.length) {
    const hero = covering[0];
    const reduced = Math.max(0, pendingHit.runs - 1);
    return {
      kind: reduced === 0 ? "dot" : "run",
      runs: reduced,
      zone,
      by: hero,
      saved: true,
      label: reduced === 0 ? `SAVED BY ${nameOf(hero).toUpperCase()}! DOT` : `CUT OFF (${reduced} RUN${reduced === 1 ? "" : "S"})`
    };
  }
  return {
    kind: pendingHit.runs >= 4 ? "four" : "run",
    runs: pendingHit.runs,
    zone,
    label: pendingHit.runs === 1 ? "1 RUN" : `${pendingHit.runs} RUNS`
  };
}

function finalizeBallState(cr, outcome, nameOf = (id) => id) {
  const next = JSON.parse(JSON.stringify(cr));
  const bStat = next.stats[next.batter];
  const bwStat = next.stats[next.bowler];
  const isWicket = outcome.kind === "bowled" || outcome.kind === "caught";

  bStat.balls += 1;
  bwStat.bowlBalls += 1;

  if (isWicket) {
    bStat.out = true;
    bwStat.bowlWickets += 1;
    next.inningWickets += 1;
    if (outcome.kind === "caught" && outcome.by && next.stats[outcome.by]) {
      next.stats[outcome.by].catches += 1;
    }
  } else {
    bStat.runs += outcome.runs;
    bwStat.bowlRuns += outcome.runs;
    next.inningRuns += outcome.runs;
    if (outcome.runs === 4) bStat.fours += 1;
    if (outcome.runs === 6) bStat.sixes += 1;
    if (outcome.saved && outcome.by && next.stats[outcome.by]) {
      next.stats[outcome.by].saves += 1;
    }
  }

  const symbol = isWicket ? "W" : String(outcome.runs);
  next.thisOver = [...(next.thisOver || []), symbol];
  next.ballInOver += 1;
  next.pendingHit = null;
  next.fieldVotes = {};
  next.lastResult = {
    ...outcome,
    symbol,
    batter: next.batter,
    bowler: next.bowler,
    ts: Date.now()
  };
  next.step = "result";
  next.log = `${nameOf(next.batter)}: ${outcome.label}`;
  return next;
}

export function advanceAfterBall(cr, nameOf = (id) => id) {
  const next = JSON.parse(JSON.stringify(cr));
  const overDone = next.ballInOver >= 6;
  const allOut = next.inningWickets >= next.maxWickets;

  if (overDone) {
    next.overIdx += 1;
    next.ballInOver = 0;
    next.thisOver = [];
  }

  const inningDone = allOut || next.overIdx >= next.overs;

  if (inningDone) {
    next.inningIdx += 1;
    if (next.inningIdx >= next.order.length) {
      // Match finished! Rank batters by runs (tie-break: fewer balls)
      const ranked = next.order.slice().sort((a, b) => {
        const ra = next.stats[a]?.runs || 0;
        const rb = next.stats[b]?.runs || 0;
        if (rb !== ra) return rb - ra;
        return (next.stats[a]?.balls || 0) - (next.stats[b]?.balls || 0);
      });
      next.winnerId = ranked[0];
      next.step = "over";
      next.log = `${nameOf(ranked[0])} wins Turf Cricket with ${next.stats[ranked[0]].runs} runs!`;
      return next;
    }

    // Rotate to next batter, reset over & assign next bowler
    next.overIdx = 0;
    next.ballInOver = 0;
    next.thisOver = [];
    next.inningRuns = 0;
    next.inningWickets = 0;
    next.batter = next.order[next.inningIdx];
    next.bowler = nextBowlerFor(next.order, next.batter, 0);
    const fz = {};
    getFielders(next.order, next.batter, next.bowler).forEach((fid, i) => {
      fz[fid] = ZONES[i % ZONES.length].id;
    });
    next.fieldZones = fz;
    next.step = "bowl";
    next.delivery = null;
    next.shot = null;
    next.log = `Next Batter: ${nameOf(next.batter)}! ${nameOf(next.bowler)} bowls Over 1.`;
    return next;
  }

  // Rotate bowler strictly per over!
  if (overDone) {
    next.bowler = nextBowlerFor(next.order, next.batter, next.overIdx);
    const fz = {};
    getFielders(next.order, next.batter, next.bowler).forEach((fid, i) => {
      fz[fid] = ZONES[i % ZONES.length].id;
    });
    next.fieldZones = fz;
    next.log = `Over complete! ${nameOf(next.bowler)} takes the ball.`;
  } else {
    next.log = `${nameOf(next.bowler)} bowls ball ${next.ballInOver + 1}.6 to ${nameOf(next.batter)}.`;
  }

  next.step = "bowl";
  next.delivery = null;
  next.shot = null;
  return next;
}

export function applyBowl(cr, delivery, nameOf = (id) => id) {
  const next = JSON.parse(JSON.stringify(cr));
  next.delivery = {
    line: delivery.line || "middle",
    length: delivery.length || "good",
    speed: Math.max(80, Math.min(145, Number(delivery.speed || 120)))
  };
  next.step = "bat";
  next.log = `${nameOf(next.bowler)} runs in (${next.delivery.speed} km/h)! ${nameOf(next.batter)}, swing!`;
  return next;
}

export function applyShot(cr, shot, nameOf = (id) => id, rng = Math.random) {
  const hit = evaluateShot(cr.delivery || { line: "middle", length: "good", speed: 120 }, shot, rng);
  const fielders = getFielders(cr.order, cr.batter, cr.bowler);

  if (hit.needsField && fielders.length > 0) {
    const next = JSON.parse(JSON.stringify(cr));
    next.shot = shot;
    next.pendingHit = hit;
    next.fieldVotes = {};
    next.step = "field";
    next.log = `${hit.label} toward ${hit.zone.toUpperCase()} — fielders act now!`;
    return next;
  }

  return finalizeBallState(cr, hit, nameOf);
}

export function applyField(cr, fielderId, zone, action, nameOf = (id) => id, rng = Math.random) {
  const next = JSON.parse(JSON.stringify(cr));
  next.fieldVotes = { ...(next.fieldVotes || {}), [fielderId]: { zone, action } };
  next.fieldZones = { ...(next.fieldZones || {}), [fielderId]: zone };
  const fielders = getFielders(next.order, next.batter, next.bowler);
  const allDone = fielders.every((fid) => Boolean(next.fieldVotes[fid]));
  if (allDone) {
    const resolved = resolveFielding(next.pendingHit, next.fieldVotes, next.fieldZones, fielders, nameOf, rng);
    return finalizeBallState(next, resolved, nameOf);
  }
  return next;
}

export async function runBotTurn(ctx, botId) {
  const cr = ctx.room?.cr;
  if (!cr || ctx.room.phase !== "play") return;

  if (cr.step === "bowl" && cr.bowler === botId) {
    const line = LINES[Math.floor(Math.random() * LINES.length)].id;
    const length = LENGTHS[Math.floor(Math.random() * LENGTHS.length)].id;
    const speed = 92 + Math.floor(Math.random() * 48);
    await ctx.setPath("cr", applyBowl(cr, { line, length, speed }, ctx.nameOf));
    return;
  }

  if (cr.step === "bat" && cr.batter === botId) {
    const dir = ZONES[Math.floor(Math.random() * ZONES.length)].id;
    const r = Math.random();
    const intent = r < 0.18 ? "defend" : r < 0.65 ? "drive" : "loft";
    const timing = 0.22 + Math.random() * 0.56;
    const next = applyShot(cr, { dir, intent, timing }, ctx.nameOf);
    await ctx.setPath("cr", next);
    if (next.step === "result") playBallSfx(next.lastResult);
    return;
  }

  if (cr.step === "field") {
    const fielders = getFielders(cr.order, cr.batter, cr.bowler);
    if (fielders.includes(botId) && !cr.fieldVotes?.[botId]) {
      const targetZone = Math.random() < 0.58 ? cr.pendingHit?.zone || "straight" : ZONES[Math.floor(Math.random() * ZONES.length)].id;
      const action = cr.pendingHit?.aerial ? "dive" : "stop";
      const next = applyField(cr, botId, targetZone, action, ctx.nameOf);
      await ctx.setPath("cr", next);
      if (next.step === "result") playBallSfx(next.lastResult);
    }
  }
}

export async function skipTurn(ctx) {
  const cr = ctx.room?.cr;
  if (!cr || ctx.room.phase !== "play") return;
  if (cr.step === "bowl") {
    await ctx.setPath("cr", applyBowl(cr, { line: "middle", length: "good", speed: 110 }, ctx.nameOf));
  } else if (cr.step === "bat") {
    await ctx.setPath("cr", applyShot(cr, { dir: "straight", intent: "defend", timing: 0.5 }, ctx.nameOf));
  } else if (cr.step === "field") {
    const fielders = getFielders(cr.order, cr.batter, cr.bowler);
    const resolved = resolveFielding(cr.pendingHit, cr.fieldVotes || {}, cr.fieldZones || {}, fielders, ctx.nameOf);
    await ctx.setPath("cr", finalizeBallState(cr, resolved, ctx.nameOf));
  } else if (cr.step === "result") {
    await ctx.setPath("cr", advanceAfterBall(cr, ctx.nameOf));
  }
}

function playBallSfx(res) {
  if (!res) return;
  if (res.kind === "six" || res.kind === "four") playSfx("win");
  else if (res.kind === "bowled" || res.kind === "caught") playSfx("buzz");
  else if (res.runs > 0) playSfx("pop");
  else playSfx("click");
}

function drawArenaCanvas(canvas, cr, nameOf) {
  const c = canvas.getContext("2d");
  if (!c) return;
  const W = canvas.width;
  const H = canvas.height;
  c.clearRect(0, 0, W, H);

  // Outer surround
  c.fillStyle = "#1F6F52";
  c.fillRect(0, 0, W, H);

  // Turf oval
  c.fillStyle = "#2D9E72";
  c.strokeStyle = "#FCF8F3";
  c.lineWidth = 4;
  c.beginPath();
  c.ellipse(W / 2, H / 2, W * 0.44, H * 0.42, 0, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  // Inner 30-yard circle
  c.setLineDash([7, 6]);
  c.strokeStyle = "rgba(252, 248, 243, 0.55)";
  c.lineWidth = 2;
  c.beginPath();
  c.ellipse(W / 2, H / 2, W * 0.25, H * 0.25, 0, 0, Math.PI * 2);
  c.stroke();
  c.setLineDash([]);

  // Sector Labels (Leg / Straight / Off)
  c.font = "700 11px Plus Jakarta Sans, sans-serif";
  c.textAlign = "center";
  c.fillStyle = "rgba(252, 248, 243, 0.72)";
  c.fillText("LEG", W * 0.13, H * 0.5);
  c.fillText("STRAIGHT", W * 0.5, H * 0.12);
  c.fillText("OFF", W * 0.87, H * 0.5);

  // Pitch strip
  c.fillStyle = "#EBCBB0";
  c.strokeStyle = "#C9A17D";
  c.lineWidth = 2;
  c.beginPath();
  c.roundRect(W / 2 - 22, H / 2 - 64, 44, 128, 6);
  c.fill();
  c.stroke();

  // Crease lines
  c.strokeStyle = "#FCF8F3";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(W / 2 - 20, H / 2 - 44);
  c.lineTo(W / 2 + 20, H / 2 - 44);
  c.moveTo(W / 2 - 20, H / 2 + 44);
  c.lineTo(W / 2 + 20, H / 2 + 44);
  c.stroke();

  // Highlight pending hit zone!
  const activeZone = cr.pendingHit?.zone || cr.lastResult?.zone;
  if (activeZone && (cr.step === "field" || cr.step === "result")) {
    const zx = activeZone === "leg" ? W * 0.24 : activeZone === "off" ? W * 0.76 : W * 0.5;
    const zy = activeZone === "straight" ? H * 0.22 : H * 0.45;
    c.fillStyle = "rgba(242, 192, 102, 0.35)";
    c.beginPath();
    c.arc(zx, zy, 44, 0, Math.PI * 2);
    c.fill();
  }

  // Draw Fielders
  const zoneCoords = {
    leg: [
      [W * 0.22, H * 0.48],
      [W * 0.28, H * 0.65],
      [W * 0.26, H * 0.32]
    ],
    straight: [
      [W * 0.5, H * 0.2],
      [W * 0.38, H * 0.24],
      [W * 0.62, H * 0.24]
    ],
    off: [
      [W * 0.78, H * 0.48],
      [W * 0.72, H * 0.65],
      [W * 0.74, H * 0.32]
    ]
  };
  const usedPerZone = { leg: 0, straight: 0, off: 0 };
  const fielders = getFielders(cr.order, cr.batter, cr.bowler);
  fielders.forEach((fid) => {
    const z = cr.fieldVotes?.[fid]?.zone || cr.fieldZones?.[fid] || "straight";
    const slotIdx = usedPerZone[z] % 3;
    usedPerZone[z] += 1;
    const [fx, fy] = zoneCoords[z][slotIdx];
    drawFieldDot(c, fx, fy, "#5BA4E5", nameOf(fid));
  });

  // Bowler & Batter dots
  drawFieldDot(c, W / 2, H / 2 - 58, "#D95944", `${nameOf(cr.bowler)} (B)`);
  drawFieldDot(c, W / 2, H / 2 + 58, "#F2C066", `${nameOf(cr.batter)} ★`);

  // Ball trajectory arc on result/field
  if (cr.step === "field" || cr.step === "result") {
    const z = cr.pendingHit?.zone || cr.lastResult?.zone || "straight";
    const tx = z === "leg" ? W * 0.22 : z === "off" ? W * 0.78 : W * 0.5;
    const ty = z === "straight" ? H * 0.14 : H * 0.42;
    c.strokeStyle = "#FCF8F3";
    c.lineWidth = 3;
    c.setLineDash([5, 5]);
    c.beginPath();
    c.moveTo(W / 2, H / 2 + 46);
    c.quadraticCurveTo(W / 2, H / 2 - 10, tx, ty);
    c.stroke();
    c.setLineDash([]);

    c.fillStyle = "#D95944";
    c.strokeStyle = "#FCF8F3";
    c.lineWidth = 2;
    c.beginPath();
    c.arc(tx, ty, 8, 0, Math.PI * 2);
    c.fill();
    c.stroke();
  }

  // Big result banner
  if (cr.step === "result" && cr.lastResult) {
    const txt = cr.lastResult.label || "";
    const isBig = cr.lastResult.kind === "six" || cr.lastResult.kind === "four";
    const isOut = cr.lastResult.kind === "bowled" || cr.lastResult.kind === "caught";
    c.font = "800 22px Plus Jakarta Sans, sans-serif";
    const tw = Math.max(160, c.measureText(txt).width + 38);
    c.fillStyle = isOut ? "#B43726" : isBig ? "#F2C066" : "rgba(18, 30, 43, 0.88)";
    c.beginPath();
    c.roundRect(W / 2 - tw / 2, H / 2 - 24, tw, 48, 999);
    c.fill();
    c.fillStyle = isBig && !isOut ? "#223E5B" : "#FCF8F3";
    c.fillText(txt, W / 2, H / 2 + 8);
  }
}

function drawFieldDot(c, x, y, color, label) {
  c.fillStyle = color;
  c.strokeStyle = "#223E5B";
  c.lineWidth = 2.5;
  c.beginPath();
  c.arc(x, y, 10, 0, Math.PI * 2);
  c.fill();
  c.stroke();

  c.font = "700 10px Plus Jakarta Sans, sans-serif";
  c.textAlign = "center";
  const short = String(label || "").slice(0, 11);
  const w = c.measureText(short).width + 8;
  c.fillStyle = "rgba(18, 30, 43, 0.82)";
  c.beginPath();
  c.roundRect(x - w / 2, y + 12, w, 15, 6);
  c.fill();
  c.fillStyle = "#FCF8F3";
  c.fillText(short, x, y + 23);
}

export function render(container, ctx) {
  cleanup();
  const { room, my, isHost, isSpectator, nameOf } = ctx;
  const cr = room?.cr;
  if (!cr) return;

  const fielders = getFielders(cr.order, cr.batter, cr.bowler);
  const myRole =
    my === cr.batter
      ? "BATTER"
      : my === cr.bowler
        ? "BOWLER"
        : fielders.includes(my)
          ? "FIELDER"
          : "WATCHING";

  const root = el("div", null, "cr-game");

  // Top Scoreboard HUD
  const dispOver = cr.ballInOver >= 6 ? `${cr.overIdx + 1}.0` : `${cr.overIdx}.${cr.ballInOver}`;
  const hud = el("div", null, "cr-hud");
  hud.append(
    el("span", `${nameOf(cr.batter)}: ${cr.inningRuns}/${cr.inningWickets}`, "cr-hud-pill score"),
    el("span", `Over ${dispOver} / ${cr.overs}.0`, "cr-hud-pill"),
    el("span", `Inning ${cr.inningIdx + 1}/${cr.order.length}`, "cr-hud-pill"),
    el("span", myRole, `cr-hud-pill role-${myRole.toLowerCase()}`)
  );
  root.append(hud);

  // This-over balls strip
  const overStrip = el("div", null, "cr-over-strip");
  overStrip.append(el("span", `Bowler: ${nameOf(cr.bowler)}`, "cr-over-lbl"));
  const ballsWrap = el("div", null, "cr-balls");
  for (let i = 0; i < 6; i++) {
    const sym = cr.thisOver?.[i] ?? "";
    const cls = "cr-ball" + (sym === "W" ? " wkt" : sym === "6" || sym === "4" ? " big" : sym !== "" ? " run" : "");
    ballsWrap.append(el("span", sym || "·", cls));
  }
  overStrip.append(ballsWrap);
  root.append(overStrip);

  // Live Arena Canvas
  const canvasWrap = el("div", null, "cr-canvas-wrap");
  const canvas = document.createElement("canvas");
  canvas.className = "cr-canvas";
  canvas.width = 640;
  canvas.height = 380;
  canvasWrap.append(canvas);
  root.append(canvasWrap);
  drawArenaCanvas(canvas, cr, nameOf);

  if (cr.log) root.append(el("p", cr.log, "note center cr-log"));

  // ===== MATCH OVER PODIUM =====
  if (cr.step === "over") {
    const ranked = cr.order.slice().sort((a, b) => {
      const ra = cr.stats?.[a]?.runs || 0;
      const rb = cr.stats?.[b]?.runs || 0;
      if (rb !== ra) return rb - ra;
      return (cr.stats?.[a]?.balls || 0) - (cr.stats?.[b]?.balls || 0);
    });
    const bestBowler = cr.order.slice().sort((a, b) => {
      const wa = cr.stats?.[a]?.bowlWickets || 0;
      const wb = cr.stats?.[b]?.bowlWickets || 0;
      if (wb !== wa) return wb - wa;
      return (cr.stats?.[a]?.bowlRuns || 0) - (cr.stats?.[b]?.bowlRuns || 0);
    })[0];
    const bestFielder = cr.order.slice().sort((a, b) => {
      const fa = (cr.stats?.[a]?.catches || 0) * 2 + (cr.stats?.[a]?.saves || 0);
      const fb = (cr.stats?.[b]?.catches || 0) * 2 + (cr.stats?.[b]?.saves || 0);
      return fb - fa;
    })[0];

    const champ = ranked[0];
    const champName = nameOf(champ);
    const champTitle = champName.toLowerCase() === "you" ? "You Win Turf Cricket! 🏆" : `${champName} Wins Turf Cricket! 🏆`;
    const pod = el("section", null, "surface cr-podium");
    pod.append(
      el("span", "Match Complete", "phase-tag"),
      el("h2", champTitle),
      el("p", `Champion Batter: ${champName} (${cr.stats[champ].runs}R) · Best Bowler: ${nameOf(bestBowler)} (${cr.stats[bestBowler].bowlWickets}W) · Best Fielder: ${nameOf(bestFielder)} (${cr.stats[bestFielder].catches}C/${cr.stats[bestFielder].saves}S)`, "note center")
    );

    const tbl = el("div", null, "cr-scorecard");
    const hdr = el("div", null, "cr-sc-row head");
    hdr.append(el("span", "Player"), el("span", "Bat"), el("span", "Bowl"), el("span", "Field"));
    tbl.append(hdr);
    ranked.forEach((uid, i) => {
      const st = cr.stats?.[uid] || {};
      const row = el("div", null, "cr-sc-row" + (i === 0 ? " lead" : "") + (uid === my ? " is-me" : ""));
      row.append(
        el("strong", `${i + 1}. ${nameOf(uid)}`),
        el("span", `${st.runs || 0}(${st.balls || 0})`),
        el("span", `${st.bowlWickets || 0}/${st.bowlRuns || 0}`),
        el("span", `${st.catches || 0}C ${st.saves || 0}S`)
      );
      tbl.append(row);
    });
    pod.append(tbl);

    if (isHost) {
      const again = el("button", "Play Again", "btn go", () => playAgain(ctx));
      again.type = "button";
      pod.append(again);
    }
    root.append(pod);
    container.append(root);
    return;
  }

  // ===== ACTIVE CONTROLS PANEL =====
  const panel = el("section", null, "surface cr-panel");

  if (cr.step === "bowl") {
    if (my === cr.bowler && !isSpectator) {
      panel.append(el("h3", "Your Ball — Choose Delivery", "panel-title"));
      panel.append(
        optionChips("Line", LINES.map((l) => ({ value: l.id, label: l.label })), draftLine, (v) => { draftLine = v; ctx.rerender(); }),
        optionChips("Length", LENGTHS.map((l) => ({ value: l.id, label: l.label })), draftLength, (v) => { draftLength = v; ctx.rerender(); })
      );
      const spRow = el("div", null, "opt-row");
      const spLbl = el("span", `Speed: ${draftSpeed} km/h`, "opt-label");
      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "85";
      slider.max = "142";
      slider.value = String(draftSpeed);
      slider.className = "cr-slider";
      slider.addEventListener("input", () => {
        draftSpeed = Number(slider.value);
        spLbl.textContent = `Speed: ${draftSpeed} km/h`;
      });
      spRow.append(spLbl, slider);
      panel.append(spRow);

      const bowlBtn = el("button", "Bowl Delivery", "btn go", () => {
        playSfx("card");
        ctx.setPath("cr", applyBowl(cr, { line: draftLine, length: draftLength, speed: draftSpeed }, nameOf));
      });
      bowlBtn.type = "button";
      panel.append(bowlBtn);
    } else {
      panel.append(
        el("strong", `Waiting for ${nameOf(cr.bowler)} to bowl…`),
        el("span", my === cr.batter ? "Get ready to time your swing!" : "Watch your fielding zone closely.", "note")
      );
    }
  } else if (cr.step === "bat") {
    if (my === cr.batter && !isSpectator) {
      const hintSpeed = cr.delivery?.speed >= 130 ? "FAST" : cr.delivery?.speed <= 100 ? "SLOW" : "MEDIUM";
      panel.append(
        el("h3", `Incoming ${hintSpeed} ball (${cr.delivery?.length || "good"})!`, "panel-title"),
        optionChips("Direction", ZONES.map((z) => ({ value: z.id, label: z.label })), draftDir, (v) => { draftDir = v; ctx.rerender(); }),
        optionChips("Shot", SHOTS.map((s) => ({ value: s.id, label: s.label })), draftShot, (v) => { draftShot = v; ctx.rerender(); })
      );

      // Interactive Timing Meter!
      const tmWrap = el("div", null, "cr-timing-wrap");
      tmWrap.append(el("span", "Swing Timing (hit the green center!)", "opt-label"));
      const tmTrack = el("div", null, "cr-timing-track");
      tmTrack.append(el("div", null, "cr-timing-sweet"));
      const tmCursor = el("div", null, "cr-timing-cursor");
      tmTrack.append(tmCursor);
      tmWrap.append(tmTrack);
      panel.append(tmWrap);

      const key = `${cr.inningIdx}:${cr.overIdx}:${cr.ballInOver}`;
      if (key !== lastTimingKey) {
        lastTimingKey = key;
        timingPos = 0.08;
        timingDir = 1;
      }
      const speedFactor = cr.delivery?.speed >= 130 ? 1.5 : cr.delivery?.length === "spin" ? 0.95 : 1.22;
      let prevTs = 0;
      const tick = (ts) => {
        if (!prevTs) prevTs = ts;
        const dt = Math.min(0.05, (ts - prevTs) / 1000);
        prevTs = ts;
        timingPos += timingDir * dt * speedFactor;
        if (timingPos >= 1) { timingPos = 1; timingDir = -1; }
        if (timingPos <= 0) { timingPos = 0; timingDir = 1; }
        tmCursor.style.left = `${timingPos * 100}%`;
        timerRaf = requestAnimationFrame(tick);
      };
      timerRaf = requestAnimationFrame(tick);

      const swingBtn = el("button", "SWING BAT!", "btn go cr-swing-btn", () => {
        if (timerRaf) { cancelAnimationFrame(timerRaf); timerRaf = null; }
        const next = applyShot(cr, { dir: draftDir, intent: draftShot, timing: timingPos }, nameOf);
        ctx.setPath("cr", next);
        if (next.step === "result") playBallSfx(next.lastResult);
        else playSfx("alert");
      });
      swingBtn.type = "button";
      panel.append(swingBtn);
    } else {
      panel.append(
        el("strong", `${nameOf(cr.batter)} is lining up the shot…`),
        el("span", my === cr.bowler ? `Delivered ${cr.delivery?.line} / ${cr.delivery?.length} (${cr.delivery?.speed} km/h).` : "Be ready if the ball comes your way!", "note")
      );
    }
  } else if (cr.step === "field") {
    const iAmFielder = fielders.includes(my) && !isSpectator;
    const myVote = cr.fieldVotes?.[my];
    if (iAmFielder && !myVote) {
      panel.append(
        el("h3", cr.pendingHit?.aerial ? "CATCH CHANCE! Pick zone & Dive!" : "BALL IN PLAY! Cut off the zone!", "panel-title"),
        optionChips("Cover Zone", ZONES.map((z) => ({ value: z.id, label: z.label })), draftFieldZone, (v) => { draftFieldZone = v; ctx.rerender(); })
      );
      const actRow = el("div", null, "share-row");
      const diveBtn = el("button", cr.pendingHit?.aerial ? "Dive Catch!" : "Dive Stop!", "btn go", () => {
        const next = applyField(cr, my, draftFieldZone, "dive", nameOf);
        ctx.setPath("cr", next);
        if (next.step === "result") playBallSfx(next.lastResult);
        else playSfx("pop");
      });
      diveBtn.type = "button";
      const safeBtn = el("button", "Safe Stop", "btn ghost", () => {
        const next = applyField(cr, my, draftFieldZone, "stop", nameOf);
        ctx.setPath("cr", next);
        if (next.step === "result") playBallSfx(next.lastResult);
        else playSfx("click");
      });
      safeBtn.type = "button";
      actRow.append(diveBtn, safeBtn);
      panel.append(actRow);
    } else {
      const doneCount = Object.keys(cr.fieldVotes || {}).length;
      panel.append(
        el("strong", myVote ? "Fielding locked in! Waiting for teammates…" : `Fielders chasing ball (${doneCount}/${fielders.length})…`),
        el("span", cr.pendingHit?.aerial ? "Aerial ball — catch opportunity!" : "Cutting off the boundary.", "note")
      );
    }
  } else if (cr.step === "result") {
    const nextBtn = el("button", "Next Ball →", "btn go", () => {
      if (autoAdvanceTimer) { clearTimeout(autoAdvanceTimer); autoAdvanceTimer = null; }
      const next = advanceAfterBall(cr, nameOf);
      ctx.setPath("cr", next);
      if (next.step === "over" && next.winnerId) {
        if (ctx.postEvent) ctx.postEvent(`${nameOf(next.winnerId)} won Turf Cricket! 🏆`);
        if (ctx.recordWin) ctx.recordWin([next.winnerId], { [next.winnerId]: 30 });
      }
    });
    nextBtn.type = "button";
    panel.append(el("strong", cr.lastResult?.label || "Ball complete"));
    if (isHost || my === cr.batter || my === cr.bowler) {
      panel.append(nextBtn);
    }
    if (isHost) {
      autoAdvanceTimer = setTimeout(() => {
        const next = advanceAfterBall(cr, nameOf);
        ctx.setPath("cr", next);
        if (next.step === "over" && next.winnerId) {
          if (ctx.postEvent) ctx.postEvent(`${nameOf(next.winnerId)} won Turf Cricket! 🏆`);
          if (ctx.recordWin) ctx.recordWin([next.winnerId], { [next.winnerId]: 30 });
        }
      }, 2400);
    }
  }

  root.append(panel);

  // Compact Live Match Scorecard
  const miniCard = el("details", null, "surface cr-mini-sc");
  miniCard.append(el("summary", "Live Scorecard (Bat · Bowl · Field)"));
  const tbl = el("div", null, "cr-scorecard");
  const hdr = el("div", null, "cr-sc-row head");
  hdr.append(el("span", "Player"), el("span", "Bat"), el("span", "Bowl"), el("span", "Field"));
  tbl.append(hdr);
  cr.order.forEach((uid) => {
    const st = cr.stats?.[uid] || {};
    const row = el("div", null, "cr-sc-row" + (uid === cr.batter ? " is-bat" : "") + (uid === my ? " is-me" : ""));
    row.append(
      el("span", nameOf(uid) + (isBotId(uid) ? " (AI)" : "")),
      el("span", `${st.runs || 0}(${st.balls || 0})`),
      el("span", `${st.bowlWickets || 0}/${st.bowlRuns || 0}`),
      el("span", `${st.catches || 0}C ${st.saves || 0}S`)
    );
    tbl.append(row);
  });
  miniCard.append(tbl);
  root.append(miniCard);

  container.append(root);
}
