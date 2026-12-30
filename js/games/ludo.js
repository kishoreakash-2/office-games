import { el, optionChips } from "../utils.js";
import { playSfx } from "../sound.js";

const LUDO_ART = "./assets/ludo_card.svg";
const SVG_NS = "http://www.w3.org/2000/svg";

export const meta = {
  id: "ludo",
  name: "Ludo",
  tag: "Classic Board Race",
  shortDesc: "Roll the die, race your tokens around the board, knock friends back home, and park all tokens in the center first!",
  cover: LUDO_ART,
  minPlayers: 2,
  maxPlayers: 4,
  supportsBots: true,
  accent: "#2D9E72",
  icon: `<rect x="3" y="3" width="18" height="18" rx="4"/><circle cx="8.5" cy="8.5" r="1.4" fill="currentColor"/><circle cx="15.5" cy="8.5" r="1.4" fill="currentColor"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/><circle cx="8.5" cy="15.5" r="1.4" fill="currentColor"/><circle cx="15.5" cy="15.5" r="1.4" fill="currentColor"/>`,
  rules: [
    "Each player gets 2 or 4 cute tokens inside their corner yard (2 players sit diagonally opposite!).",
    "Roll a 6 (or 1 / 6 in Quick Start mode) to bring a token onto your starting square.",
    "Roll a 6, capture an opponent on an unprotected square, or reach Home for an extra turn! Three 6s in a row skips your turn.",
    "Stars (★) and all 4 starting squares are safe zones — tokens cannot be captured there.",
    "Land on the center Home triangle with an exact roll. First player to bring all tokens Home wins!"
  ],
  defaultOptions: {
    tokens: 4,
    exitRule: "six"
  }
};

export const COLORS = {
  r: { id: "r", name: "Coral", fill: "#F69176", deep: "#D95944", soft: "#FDE5DE", start: 0 },
  g: { id: "g", name: "Mint", fill: "#6DC29F", deep: "#1F6F52", soft: "#E1F3EB", start: 13 },
  y: { id: "y", name: "Honey", fill: "#F2C066", deep: "#A8641D", soft: "#FDF1D9", start: 26 },
  b: { id: "b", name: "Navy", fill: "#4C7DAE", deep: "#223E5B", soft: "#E2ECF5", start: 39 }
};

export const COLOR_ORDER = ["r", "g", "y", "b"];
export const SAFE_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const FINISH_POS = 56;

// Exact 52-cell outer clockwise Ludo track on a 15×15 grid [row, col]
export const MAIN_PATH = [
  // Red arm -> up left of top arm
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7], [0, 8],
  // Green arm -> right along top of right arm
  [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14], [8, 14],
  // Yellow arm -> down right of bottom arm
  [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7], [14, 6],
  // Blue arm -> left along bottom of left arm
  [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0]
];

export const HOME_PATHS = {
  r: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  g: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  y: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  b: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]]
};

// Center finish positions (fractional [row, col] inside each color's home triangle)
export const FINISH_SPOTS = {
  r: [[6.7, 6.22], [7.3, 6.22], [6.88, 6.58], [7.18, 6.58]],
  g: [[6.22, 6.7], [6.22, 7.3], [6.58, 6.88], [6.58, 7.18]],
  y: [[6.7, 7.78], [7.3, 7.78], [6.88, 7.42], [7.18, 7.42]],
  b: [[7.78, 6.7], [7.78, 7.3], [7.42, 6.88], [7.42, 7.18]]
};

// Yard resting positions (centered 2×2 inside each 6×6 corner yard)
export const YARD_SPOTS = {
  r: [[1.95, 1.95], [1.95, 3.05], [3.05, 1.95], [3.05, 3.05]],
  g: [[1.95, 10.95], [1.95, 12.05], [3.05, 10.95], [3.05, 12.05]],
  y: [[10.95, 10.95], [10.95, 12.05], [12.05, 10.95], [12.05, 12.05]],
  b: [[10.95, 1.95], [10.95, 3.05], [12.05, 1.95], [12.05, 3.05]]
};

const STACK_OFFSETS = [
  [0, 0],
  [-0.19, -0.19],
  [0.19, 0.19],
  [-0.19, 0.19],
  [0.19, -0.19]
];

const DIE_PIPS = {
  1: [[50, 50]],
  2: [[28, 28], [72, 72]],
  3: [[28, 28], [50, 50], [72, 72]],
  4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
  6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]]
};

let lastSeenRollSeq = -1;
let animTimer = null;

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    node.setAttribute(k, String(v));
  }
  return node;
}

export function assignColors(playerIds) {
  const seats =
    playerIds.length === 2
      ? ["r", "y"]
      : playerIds.length === 3
        ? ["r", "g", "y"]
        : ["r", "g", "y", "b"];
  const map = {};
  playerIds.forEach((id, idx) => {
    map[id] = seats[idx];
  });
  return map;
}

export function globalIndex(color, pos) {
  if (pos < 0 || pos > 50) return null;
  return (COLORS[color].start + pos) % 52;
}

export function getCellCoord(color, pos, tokenIdx = 0) {
  if (pos === -1) return YARD_SPOTS[color][tokenIdx % 4];
  if (pos >= 0 && pos <= 50) return MAIN_PATH[globalIndex(color, pos)];
  if (pos >= 51 && pos <= 55) return HOME_PATHS[color][pos - 51];
  return FINISH_SPOTS[color][tokenIdx % 4];
}

export function canExitYard(die, exitRule) {
  return die === 6 || (exitRule === "oneOrSix" && die === 1);
}

export function getLegalMoves(ludo, uid, die) {
  if (!ludo || ludo.winner) return [];
  const arr = ludo.tokens?.[uid] || [];
  const moves = [];
  for (let i = 0; i < arr.length; i++) {
    const pos = arr[i];
    if (pos === FINISH_POS) continue;
    if (pos === -1) {
      if (canExitYard(die, ludo.exitRule)) moves.push(i);
    } else if (pos + die <= FINISH_POS) {
      moves.push(i);
    }
  }
  return moves;
}

function nextPlayer(order, curUid) {
  const idx = order.indexOf(curUid);
  if (idx < 0) return order[0];
  return order[(idx + 1) % order.length];
}

export function applyRollState(ludo, uid, die, nameOf = (id) => id) {
  const next = {
    ...ludo,
    die,
    rollSeq: (ludo.rollSeq || 0) + 1
  };
  const nextSixes = die === 6 ? (ludo.sixes || 0) + 1 : 0;

  if (nextSixes >= 3) {
    const nxt = nextPlayer(ludo.order, uid);
    return {
      ...next,
      sixes: 0,
      rolled: false,
      turn: nxt,
      log: `${nameOf(uid)} rolled three 6s in a row — turn passes to ${nameOf(nxt)}!`
    };
  }

  const legal = getLegalMoves(next, uid, die);
  if (!legal.length) {
    const nxt = nextPlayer(ludo.order, uid);
    return {
      ...next,
      sixes: 0,
      rolled: false,
      turn: nxt,
      log: `${nameOf(uid)} rolled ${die} — no moves. ${nameOf(nxt)}'s turn.`
    };
  }

  return {
    ...next,
    sixes: nextSixes,
    rolled: true,
    turn: uid,
    log: `${nameOf(uid)} rolled ${die}! Tap a glowing token to move.`
  };
}

export function applyMoveState(ludo, uid, tokenIdx, nameOf = (id) => id) {
  const die = ludo.die;
  const color = ludo.colors[uid];
  const tokens = {};
  for (const id of ludo.order) tokens[id] = (ludo.tokens[id] || []).slice();

  const curPos = tokens[uid][tokenIdx];
  const targetPos = curPos === -1 ? 0 : curPos + die;
  tokens[uid][tokenIdx] = targetPos;

  // Capture check on unprotected outer track cells
  let captured = [];
  const gIdx = globalIndex(color, targetPos);
  if (gIdx !== null && !SAFE_INDICES.has(gIdx)) {
    for (const oppId of ludo.order) {
      if (oppId === uid) continue;
      const oppColor = ludo.colors[oppId];
      for (let k = 0; k < tokens[oppId].length; k++) {
        if (globalIndex(oppColor, tokens[oppId][k]) === gIdx) {
          tokens[oppId][k] = -1;
          captured.push(oppId);
        }
      }
    }
  }

  const reachedHome = targetPos === FINISH_POS;
  const exited = curPos === -1 && targetPos === 0;
  const allHome = tokens[uid].every((p) => p === FINISH_POS);
  const extraTurn = !allHome && (die === 6 || captured.length > 0 || reachedHome);
  const nextTurn = allHome ? uid : extraTurn ? uid : nextPlayer(ludo.order, uid);

  let log = `${nameOf(uid)} moved token #${tokenIdx + 1}`;
  if (allHome) {
    log = `${nameOf(uid)} brought all tokens Home and wins! 🎉`;
  } else if (captured.length > 0) {
    const names = [...new Set(captured)].map(nameOf).join(" & ");
    log = `${nameOf(uid)} bumped ${names} home! Roll again!`;
  } else if (reachedHome) {
    log = `${nameOf(uid)} parked a token Home! Roll again!`;
  } else if (exited) {
    log = die === 6
      ? `${nameOf(uid)} entered the board! Roll again!`
      : `${nameOf(uid)} entered the board!`;
  } else if (die === 6) {
    log = `${nameOf(uid)} moved +6 — bonus roll!`;
  } else {
    log = `${nameOf(uid)} moved +${die}. ${nameOf(nextTurn)}'s turn.`;
  }

  return {
    state: {
      ...ludo,
      tokens,
      rolled: false,
      sixes: extraTurn ? (die === 6 ? ludo.sixes || 0 : 0) : 0,
      turn: nextTurn,
      winner: allHome ? uid : null,
      log
    },
    capturedCount: captured.length,
    reachedHome,
    extraTurn,
    winner: allHome ? uid : null
  };
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Tokens per player",
      [
        { value: 4, label: "4 tokens (Classic)" },
        { value: 2, label: "2 tokens (Quick)" }
      ],
      opts.tokens ?? 4,
      (val) => onChange({ tokens: Number(val) })
    ),
    optionChips(
      "Leave yard on",
      [
        { value: "six", label: "6 only (Classic)" },
        { value: "oneOrSix", label: "1 or 6 (Fast)" }
      ],
      opts.exitRule || "six",
      (val) => onChange({ exitRule: val })
    )
  );
  return wrap;
}

export async function start(ctx) {
  const opts = { ...meta.defaultOptions, ...(ctx.room.options || {}) };
  const order = ctx.playerIds.slice(0, 4);
  const colors = assignColors(order);
  const tokenCount = Number(opts.tokens) === 2 ? 2 : 4;
  const tokens = {};
  order.forEach((id) => {
    tokens[id] = Array(tokenCount).fill(-1);
  });
  const matchId = (ctx.room.ludo?.matchId || 0) + 1;

  await ctx.updateRoom({
    phase: "play",
    ludo: {
      matchId,
      order,
      colors,
      tokens,
      tokenCount,
      exitRule: opts.exitRule === "oneOrSix" ? "oneOrSix" : "six",
      turn: order[0],
      die: 0,
      rolled: false,
      sixes: 0,
      rollSeq: 0,
      winner: null,
      log: `${ctx.nameOf(order[0])} goes first! Roll the dice.`
    }
  });
}

export async function playAgain(ctx) {
  await ctx.updateRoom({ phase: "lobby", ludo: null });
}

export function cleanup() {
  if (animTimer) {
    clearTimeout(animTimer);
    animTimer = null;
  }
  lastSeenRollSeq = -1;
}

function buildDiceSvg(val, rolling = false) {
  const svg = svgEl("svg", {
    viewBox: "0 0 100 100",
    class: "ludo-die-svg" + (rolling ? " rolling" : "")
  });
  svg.append(
    svgEl("rect", {
      x: 5,
      y: 5,
      width: 90,
      height: 90,
      rx: 22,
      class: "ludo-die-face"
    })
  );
  if (val >= 1 && val <= 6) {
    const isLucky = val === 6 || val === 1;
    DIE_PIPS[val].forEach(([cx, cy]) => {
      svg.append(
        svgEl("circle", {
          cx,
          cy,
          r: val === 1 ? 11 : 8.5,
          class: "ludo-die-pip" + (isLucky ? " lucky" : "")
        })
      );
    });
  } else {
    const txt = svgEl("text", {
      x: 50,
      y: 62,
      "text-anchor": "middle",
      class: "ludo-die-q"
    });
    txt.textContent = "?";
    svg.append(txt);
  }
  return svg;
}

function drawStar(cx, cy, rOuter = 13, rInner = 6) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const ang = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 === 0 ? rOuter : rInner;
    pts.push(`${(cx + Math.cos(ang) * rad).toFixed(1)},${(cy + Math.sin(ang) * rad).toFixed(1)}`);
  }
  return svgEl("polygon", { points: pts.join(" "), class: "ludo-star" });
}

function buildBoardSvg(ludo, ctx, legalMoves, onMoveToken) {
  const cell = 40; // 15 * 40 = 600
  const svg = svgEl("svg", {
    viewBox: "0 0 600 600",
    class: "ludo-board-svg",
    role: "img",
    "aria-label": "Ludo game board"
  });

  // Base board fill
  svg.append(svgEl("rect", { x: 0, y: 0, width: 600, height: 600, rx: 22, class: "ludo-bg" }));

  // Outer 52 track cells
  MAIN_PATH.forEach(([r, c], idx) => {
    let cls = "ludo-cell";
    let startColor = null;
    for (const cid of COLOR_ORDER) {
      if (COLORS[cid].start === idx) startColor = cid;
    }
    svg.append(
      svgEl("rect", {
        x: c * cell + 1,
        y: r * cell + 1,
        width: cell - 2,
        height: cell - 2,
        rx: 6,
        class: cls,
        style: startColor ? `fill: var(--ludo-${startColor}-soft);` : ""
      })
    );
    if (SAFE_INDICES.has(idx)) {
      svg.append(drawStar(c * cell + cell / 2, r * cell + cell / 2, 11, 5));
    }
  });

  // Home stretch columns
  for (const cid of COLOR_ORDER) {
    HOME_PATHS[cid].forEach(([r, c]) => {
      svg.append(
        svgEl("rect", {
          x: c * cell + 1,
          y: r * cell + 1,
          width: cell - 2,
          height: cell - 2,
          rx: 6,
          class: "ludo-home-cell",
          style: `fill: ${COLORS[cid].fill};`
        })
      );
    });
  }

  // Center 3×3 Home Triangles (240..360)
  const center = [
    { cid: "r", pts: "240,240 240,360 300,300" },
    { cid: "g", pts: "240,240 360,240 300,300" },
    { cid: "y", pts: "360,240 360,360 300,300" },
    { cid: "b", pts: "240,360 360,360 300,300" }
  ];
  center.forEach(({ cid, pts }) => {
    svg.append(svgEl("polygon", { points: pts, class: "ludo-center-tri", fill: COLORS[cid].fill }));
  });
  svg.append(svgEl("circle", { cx: 300, cy: 300, r: 16, class: "ludo-center-dot" }));

  // 4 Corner Yards (6×6 cells = 240×240)
  const yards = [
    { cid: "r", x: 0, y: 0 },
    { cid: "g", x: 360, y: 0 },
    { cid: "y", x: 360, y: 360 },
    { cid: "b", x: 0, y: 360 }
  ];
  yards.forEach(({ cid, x, y }) => {
    const ownerId = ludo.order.find((id) => ludo.colors[id] === cid);
    svg.append(
      svgEl("rect", {
        x: x + 6,
        y: y + 6,
        width: 228,
        height: 228,
        rx: 26,
        class: "ludo-yard",
        fill: COLORS[cid].fill,
        opacity: ownerId ? "1" : "0.35"
      })
    );
    svg.append(
      svgEl("rect", {
        x: x + 36,
        y: y + 36,
        width: 168,
        height: 168,
        rx: 22,
        class: "ludo-yard-inner"
      })
    );
    YARD_SPOTS[cid].forEach(([sr, sc]) => {
      svg.append(
        svgEl("circle", {
          cx: (sc + 0.5) * cell,
          cy: (sr + 0.5) * cell,
          r: 17,
          class: "ludo-yard-slot",
          style: `stroke: ${COLORS[cid].fill};`
        })
      );
    });
    if (ownerId) {
      const label = svgEl("text", {
        x: x + 120,
        y: y + 26,
        "text-anchor": "middle",
        class: "ludo-yard-label",
        fill: cid === "b" ? "#FFFFFF" : "#182B3E"
      });
      label.textContent = ctx.nameOf(ownerId).slice(0, 10);
      svg.append(label);
    }
  });

  // Group tokens occupying the same board cell so stacks offset cleanly
  const cellGroups = new Map();
  const entries = [];
  for (const uid of ludo.order) {
    const cid = ludo.colors[uid];
    const arr = ludo.tokens[uid] || [];
    arr.forEach((pos, idx) => {
      const [r, c] = getCellCoord(cid, pos, idx);
      const isMovable = ludo.turn === ctx.my && uid === ctx.my && ludo.rolled && legalMoves.includes(idx);
      const key = `${pos === -1 ? "Y" : pos === FINISH_POS ? "F" : "B"}:${Math.round(r * 10)}:${Math.round(c * 10)}`;
      const list = cellGroups.get(key) || [];
      list.push({ uid, cid, idx, pos, r, c, isMovable });
      cellGroups.set(key, list);
      entries.push({ key, idx, uid });
    });
  }

  // Draw non-movable tokens first, movable tokens on top so they are effortless to tap!
  const flat = [];
  cellGroups.forEach((list) => {
    const n = list.length;
    list.forEach((item, stackIdx) => {
      const off = n > 1 && item.pos >= 0 && item.pos <= 55 ? STACK_OFFSETS[stackIdx % STACK_OFFSETS.length] : [0, 0];
      flat.push({ ...item, ox: off[1] * cell, oy: off[0] * cell, radius: n > 1 && item.pos >= 0 && item.pos <= 55 ? 11.5 : 14 });
    });
  });
  flat.sort((a, b) => Number(a.isMovable) - Number(b.isMovable));

  flat.forEach((t) => {
    const cx = (t.c + 0.5) * cell + t.ox;
    const cy = (t.r + 0.5) * cell + t.oy;
    const g = svgEl("g", {
      class: "ludo-token" + (t.isMovable ? " movable" : ""),
      transform: `translate(${cx.toFixed(1)}, ${cy.toFixed(1)})`
    });
    if (t.isMovable) {
      g.setAttribute("role", "button");
      g.setAttribute("tabindex", "0");
      g.setAttribute("aria-label", `Move token ${t.idx + 1}`);
      g.append(svgEl("circle", { r: t.radius + 6, class: "ludo-pulse-ring" }));
      g.addEventListener("click", () => onMoveToken(t.idx));
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onMoveToken(t.idx);
        }
      });
    }
    g.append(
      svgEl("circle", { r: t.radius, cy: 2, class: "ludo-token-shadow" }),
      svgEl("circle", { r: t.radius, fill: COLORS[t.cid].deep, class: "ludo-token-base" }),
      svgEl("circle", { r: t.radius - 3.5, cy: -1, fill: COLORS[t.cid].fill, class: "ludo-token-top" })
    );
    const num = svgEl("text", {
      y: 3.5,
      "text-anchor": "middle",
      class: "ludo-token-num"
    });
    num.textContent = String(t.idx + 1);
    g.append(num);
    svg.append(g);
  });

  return svg;
}

export function render(container, ctx) {
  const ludo = ctx.room.ludo;
  if (!ludo) {
    container.append(el("p", "Waiting for host to start Ludo…", "note center"));
    return;
  }

  const wrap = el("div", null, "ludo-game");
  const isMyTurn = !ludo.winner && ludo.turn === ctx.my;
  const legalMoves = isMyTurn && ludo.rolled ? getLegalMoves(ludo, ctx.my, ludo.die) : [];
  const shouldSpin = ludo.rollSeq > 0 && ludo.rollSeq !== lastSeenRollSeq;
  if (shouldSpin) {
    lastSeenRollSeq = ludo.rollSeq;
    if (animTimer) clearTimeout(animTimer);
    animTimer = setTimeout(() => {
      const d = container.querySelector(".ludo-die-svg.rolling");
      if (d) d.classList.remove("rolling");
    }, 360);
  }

  // Turn + players pill strip
  const topStrip = el("div", null, "ludo-players-strip");
  ludo.order.forEach((uid) => {
    const cid = ludo.colors[uid];
    const cInfo = COLORS[cid];
    const homeCount = (ludo.tokens[uid] || []).filter((p) => p === FINISH_POS).length;
    const isActive = !ludo.winner && ludo.turn === uid;
    const pill = el("div", null, "ludo-player-pill" + (isActive ? " active" : ""));
    const dot = el("span", "", "ludo-color-dot");
    dot.style.backgroundColor = cInfo.fill;
    dot.style.borderColor = cInfo.deep;
    pill.append(
      dot,
      el("span", ctx.nameOf(uid), "ludo-p-name"),
      el("span", `${homeCount}/${ludo.tokenCount}`, "ludo-p-score")
    );
    topStrip.append(pill);
  });
  wrap.append(topStrip);

  // Action log banner
  if (ludo.log) {
    wrap.append(el("p", ludo.log, "ludo-log"));
  }

  // Winner card
  if (ludo.winner) {
    const winCard = el("div", null, "surface ludo-win-card");
    const winColor = COLORS[ludo.colors[ludo.winner]];
    winCard.append(
      el("span", "Winner!", "phase-tag"),
      el("h2", `${ctx.nameOf(ludo.winner)} (${winColor.name}) Wins! 🎉`, "ludo-win-title")
    );
    if (ctx.isHost) {
      const again = el("button", "Play Again", "btn go", () => playAgain(ctx));
      again.type = "button";
      winCard.append(again);
    } else {
      winCard.append(el("p", `Waiting for ${ctx.nameOf(ctx.room.host)} to start another round…`, "note center"));
    }
    wrap.append(winCard);
  }

  const doRoll = async () => {
    if (!isMyTurn || ludo.rolled || ludo.winner) return;
    playSfx("dice");
    const die = Math.floor(Math.random() * 6) + 1;
    const nextState = applyRollState(ludo, ctx.my, die, ctx.nameOf);
    await ctx.setPath("ludo", nextState);
  };

  const doMove = async (tokenIdx) => {
    if (!isMyTurn || !ludo.rolled || !legalMoves.includes(tokenIdx) || ludo.winner) return;
    playSfx("click");
    const { state } = applyMoveState(ludo, ctx.my, tokenIdx, ctx.nameOf);
    await ctx.setPath("ludo", state);
    if (state.winner) {
      playSfx("win");
      if (ctx.postEvent) ctx.postEvent(`${ctx.nameOf(state.winner)} won Ludo! 🎉`);
      if (ctx.recordWin) ctx.recordWin([state.winner], { [state.winner]: 25 });
    }
  };

  // Board container
  const boardCard = el("div", null, "ludo-board-card");
  boardCard.append(buildBoardSvg(ludo, ctx, legalMoves, doMove));
  wrap.append(boardCard);

  // Controls bar (Die + Roll CTA / quick token buttons)
  if (!ludo.winner) {
    const ctrl = el("div", null, "surface ludo-controls");
    const dieWrap = el("div", null, "ludo-die-wrap");
    dieWrap.append(buildDiceSvg(ludo.die || 0, shouldSpin));
    const ctrlBody = el("div", null, "ludo-ctrl-body");

    if (isMyTurn && !ludo.rolled) {
      ctrlBody.append(el("span", "Your turn!", "ludo-ctrl-label"));
      const rollBtn = el("button", "Roll Dice", "btn go ludo-roll-btn", doRoll);
      rollBtn.type = "button";
      ctrlBody.append(rollBtn);
    } else if (isMyTurn && ludo.rolled) {
      ctrlBody.append(el("span", `Rolled ${ludo.die} — choose a token`, "ludo-ctrl-label"));
      const pickRow = el("div", null, "ludo-quick-moves");
      legalMoves.forEach((idx) => {
        const pos = ludo.tokens[ctx.my][idx];
        const txt = pos === -1 ? `Enter #${idx + 1}` : `Move #${idx + 1}`;
        const btn = el("button", txt, "chip on ludo-move-chip", () => doMove(idx));
        btn.type = "button";
        pickRow.append(btn);
      });
      ctrlBody.append(pickRow);
    } else {
      ctrlBody.append(
        el("span", `Waiting for ${ctx.nameOf(ludo.turn)}…`, "ludo-ctrl-label"),
        el("span", ludo.rolled ? `Picking a move (${ludo.die})` : "About to roll", "note")
      );
    }

    ctrl.append(dieWrap, ctrlBody);
    wrap.append(ctrl);
  }

  container.append(wrap);
}

export function getTurnInfo(room) {
  const ludo = room?.ludo;
  if (!ludo || ludo.winner || !ludo.turn) return null;
  return {
    playerId: ludo.turn,
    key: `ludo:${ludo.turn}:${ludo.rolled ? "m" : "r"}:${ludo.die || 0}:${ludo.sixStreak || 0}:${JSON.stringify(ludo.tokens || {})}`,
    label: "Your Ludo turn!"
  };
}

export async function runBotTurn(ctx, botId) {
  const ludo = ctx.room?.ludo;
  if (!ludo || ludo.winner || ludo.turn !== botId) return;
  if (!ludo.rolled) {
    const die = Math.floor(Math.random() * 6) + 1;
    const nextState = applyRollState(ludo, botId, die, ctx.nameOf);
    await ctx.setPath("ludo", nextState);
    return;
  }
  const legal = getLegalMoves(ludo, botId, ludo.die);
  if (!legal.length) {
    const nxtIdx = (ludo.order.indexOf(botId) + 1) % ludo.order.length;
    await ctx.setPath("ludo", { ...ludo, turn: ludo.order[nxtIdx], rolled: false, sixStreak: 0 });
    return;
  }
  // Prefer exiting yard or furthest-along token
  const tokens = ludo.tokens[botId] || [];
  let pick = legal[0];
  let bestScore = -999;
  for (const idx of legal) {
    const pos = tokens[idx];
    const s = pos === -1 ? 50 : pos + (pos + ludo.die === 56 ? 80 : 0);
    if (s > bestScore) { bestScore = s; pick = idx; }
  }
  const { state } = applyMoveState(ludo, botId, pick, ctx.nameOf);
  await ctx.setPath("ludo", state);
  if (state.winner && ctx.postEvent) {
    ctx.postEvent(`${ctx.nameOf(state.winner)} won Ludo! 🎉`);
    if (ctx.recordWin) ctx.recordWin([state.winner], { [state.winner]: 25 });
  }
}

export async function skipTurn(ctx) {
  const ludo = ctx.room?.ludo;
  if (!ludo || ludo.winner || !ludo.order?.length) return;
  const idx = ludo.order.indexOf(ludo.turn);
  const nxt = ludo.order[(idx + 1) % ludo.order.length];
  await ctx.setPath("ludo", { ...ludo, turn: nxt, rolled: false, sixStreak: 0, log: `${ctx.nameOf(ludo.turn)}'s turn was skipped.` });
}
