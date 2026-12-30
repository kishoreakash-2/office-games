import { el, shuffle, optionChips, leaderboard } from "../utils.js";
import { playSfx } from "../sound.js";

const UNO_ART = "./assets/unoflip_card.svg";

export const meta = {
  id: "unoflip",
  name: "UNO Flip",
  tag: "Double-Sided Card Game",
  shortDesc: "Light Side plays nice. Play a FLIP card and the entire deck, table, and every hand flips to the brutal Dark Side!",
  cover: UNO_ART,
  minPlayers: 2,
  maxPlayers: 10,
  supportsBots: true,
  accent: "#d96b27",
  icon: `<rect x="4" y="4" width="11" height="16" rx="2"/><rect x="9" y="4" width="11" height="16" rx="2" fill="none"/><path d="M12.5 10h4M14.5 8l2 2-2 2M16.5 14h-4M14.5 16l-2-2 2-2"/>`,
  rules: [
    "Every card is double-sided: Light (Red, Yellow, Green, Blue) and Dark (Pink, Teal, Orange, Purple).",
    "Match the active color or symbol/number, or play a Wild card. Tap Draw if you have no match.",
    "Playing FLIP flips the entire deck, discard pile, and every player's hand to the other side!",
    "Dark Side action cards are fierce: Draw 5 (+5), Skip Everyone (go again!), and Wild Draw Color (draw until you pull that color!).",
    "Call UNO when down to 1–2 cards — or rivals can catch you and force you to draw 2!"
  ],
  defaultOptions: {
    goal: "round1",
    startSide: "light"
  }
};

export const LIGHT_COLORS = ["r", "y", "g", "b"];
export const DARK_COLORS = ["p", "t", "o", "u"];

const COLOR_META = {
  r: { name: "Red", short: "R" },
  y: { name: "Yellow", short: "Y" },
  g: { name: "Green", short: "G" },
  b: { name: "Blue", short: "B" },
  p: { name: "Pink", short: "P" },
  t: { name: "Teal", short: "T" },
  o: { name: "Orange", short: "O" },
  u: { name: "Purple", short: "U" },
  w: { name: "Wild", short: "W" }
};

// Local UI state for wild color picker modal
let pendingWildCardId = null;

export function getColorsForSide(side) {
  return side === "dark" ? DARK_COLORS : LIGHT_COLORS;
}

export function faceOf(card, side) {
  return side === "dark" ? card.d : card.l;
}

function buildFaces(colors, isDark) {
  const faces = [];
  for (const c of colors) {
    for (let num = 1; num <= 9; num++) {
      faces.push({ c, v: String(num) }, { c, v: String(num) });
    }
    if (isDark) {
      faces.push(
        { c, v: "d5" }, { c, v: "d5" },
        { c, v: "rev" }, { c, v: "rev" },
        { c, v: "ska" }, { c, v: "ska" },
        { c, v: "flip" }, { c, v: "flip" }
      );
    } else {
      faces.push(
        { c, v: "d1" }, { c, v: "d1" },
        { c, v: "rev" }, { c, v: "rev" },
        { c, v: "skip" }, { c, v: "skip" },
        { c, v: "flip" }, { c, v: "flip" }
      );
    }
  }
  for (let i = 0; i < 4; i++) {
    faces.push({ c: "w", v: "wild" });
    faces.push({ c: "w", v: isDark ? "wdc" : "wd2" });
  }
  return faces;
}

export function buildDeck() {
  const lights = shuffle(buildFaces(LIGHT_COLORS, false));
  const darks = shuffle(buildFaces(DARK_COLORS, true));
  const deck = lights.map((l, idx) => ({
    i: idx,
    l,
    d: darks[idx]
  }));
  return shuffle(deck);
}

export function labelForValue(v) {
  switch (v) {
    case "d1": return "+1";
    case "d5": return "+5";
    case "rev": return "⇄";
    case "skip": return "⊘";
    case "ska": return "⊘ALL";
    case "flip": return "FLIP";
    case "wild": return "W";
    case "wd2": return "W+2";
    case "wdc": return "W🎨";
    default: return String(v);
  }
}

export function subLabelForValue(v) {
  switch (v) {
    case "d1": return "Draw 1";
    case "d5": return "Draw 5";
    case "rev": return "Reverse";
    case "skip": return "Skip";
    case "ska": return "Skip All";
    case "flip": return "Flip Deck";
    case "wild": return "Wild";
    case "wd2": return "Wild +2";
    case "wdc": return "Draw Color";
    default: return "";
  }
}

export function cardPoints(face) {
  if (!face) return 0;
  const v = face.v;
  if (/^[1-9]$/.test(v)) return Number(v);
  switch (v) {
    case "d1": return 10;
    case "d5": return 20;
    case "rev": return 20;
    case "skip": return 20;
    case "flip": return 20;
    case "ska": return 30;
    case "wild": return 40;
    case "wd2": return 50;
    case "wdc": return 60;
    default: return 0;
  }
}

export function scoreHand(hand, side) {
  return (Array.isArray(hand) ? hand : []).reduce((sum, card) => sum + cardPoints(faceOf(card, side)), 0);
}

export function canPlayCard(card, side, activeColor, topValue) {
  const f = faceOf(card, side);
  if (!f) return false;
  if (f.c === "w") return true;
  if (f.c === activeColor) return true;
  if (f.v === topValue) return true;
  return false;
}

function drawFromDeck(state, count = 1) {
  const drawn = [];
  for (let i = 0; i < count; i++) {
    if (state.deck.length === 0) {
      if (state.discard.length <= 1) break;
      const top = state.discard.pop();
      state.deck = shuffle(state.discard);
      state.discard = [top];
    }
    if (state.deck.length === 0) break;
    drawn.push(state.deck.pop());
  }
  return drawn;
}

function nextIndex(order, idx, dir, step = 1) {
  const n = order.length;
  return (((idx + dir * step) % n) + n) % n;
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Match goal",
      [
        { value: "round1", label: "Quick (1 round)" },
        { value: "250", label: "First to 250" },
        { value: "500", label: "First to 500" }
      ],
      String(opts.goal || "round1"),
      (v) => onChange({ goal: v })
    ),
    optionChips(
      "Starting side",
      [
        { value: "light", label: "Light Side" },
        { value: "dark", label: "Dark Side" }
      ],
      opts.startSide || "light",
      (v) => onChange({ startSide: v })
    )
  );
  return wrap;
}

export function getBodyClass(room) {
  if (!room || room.phase === "lobby" || room.phase === "over") return "";
  const side = room.uf?.side || "light";
  return side === "dark" ? "uf-dark" : "uf-light";
}

function dealRoundState(playerIds, startSide, prevScores = null, roundNum = 1) {
  const deck = buildDeck();
  const hands = {};
  for (const id of playerIds) {
    hands[id] = deck.splice(0, 7);
  }
  // Pick a clean number card (1-9) to start discard pile
  let startIdx = deck.findIndex((c) => /^[1-9]$/.test(faceOf(c, startSide).v));
  if (startIdx === -1) startIdx = 0;
  const starter = deck.splice(startIdx, 1)[0];
  const topFace = faceOf(starter, startSide);

  const scores = prevScores ? { ...prevScores } : {};
  playerIds.forEach((id) => {
    if (scores[id] == null) scores[id] = 0;
  });

  const order = shuffle(playerIds);
  return {
    phase: "play",
    round: roundNum,
    scores,
    uf: {
      order,
      turn: 0,
      dir: 1,
      side: startSide,
      color: topFace.c === "w" ? getColorsForSide(startSide)[0] : topFace.c,
      deck,
      discard: [starter],
      hands,
      drawnCardId: null,
      unoCalled: {},
      roundPts: 0,
      roundWinner: null
    },
    winner: null,
    log: `${startSide === "dark" ? "Dark Side" : "Light Side"} start! First card is ${COLOR_META[topFace.c].name} ${labelForValue(topFace.v)}.`
  };
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for UNO Flip.`);
    return;
  }
  if (playerIds.length > meta.maxPlayers) {
    ctx.setMsg(`UNO Flip supports up to ${meta.maxPlayers} players.`);
    return;
  }
  pendingWildCardId = null;
  const startSide = room.options?.startSide === "dark" ? "dark" : "light";
  ctx.setMsg("");
  ctx.updateRoom(dealRoundState(playerIds, startSide, null, 1));
}

export function playAgain(ctx) {
  pendingWildCardId = null;
  ctx.updateRoom({
    phase: "lobby",
    scores: null,
    uf: null,
    winner: null,
    round: null,
    log: ""
  });
}

function getUnoState(uf) {
  const order = Array.isArray(uf.order) ? uf.order : [];
  const deck = Array.isArray(uf.deck) ? uf.deck.map((c) => c) : [];
  const discard = Array.isArray(uf.discard) ? uf.discard.map((c) => c) : [];
  const hands = {};
  for (const id of order) {
    hands[id] = Array.isArray(uf.hands?.[id]) ? uf.hands[id].slice() : [];
  }
  return {
    order,
    turn: uf.turn || 0,
    dir: uf.dir === -1 ? -1 : 1,
    side: uf.side === "dark" ? "dark" : "light",
    color: uf.color || "r",
    deck,
    discard,
    hands,
    drawnCardId: uf.drawnCardId ?? null,
    unoCalled: { ...(uf.unoCalled || {}) }
  };
}

export function applyPlay(uf, playerId, cardId, chosenColor, nameOf, goal = "round1", scoresIn = {}) {
  const st = getUnoState(uf);
  const currentId = st.order[st.turn];
  if (playerId !== currentId) return null;

  const hand = st.hands[playerId] || [];
  const idx = hand.findIndex((c) => c.i === cardId);
  if (idx === -1) return null;

  const card = hand[idx];
  const topCard = st.discard[st.discard.length - 1];
  const topFace = faceOf(topCard, st.side);

  if (!canPlayCard(card, st.side, st.color, topFace.v)) return null;

  const f = faceOf(card, st.side);
  const activeColors = getColorsForSide(st.side);
  if (f.c === "w" && !activeColors.includes(chosenColor)) return null;

  // Move card to discard
  hand.splice(idx, 1);
  st.discard.push(card);
  st.drawnCardId = null;

  // Clear UNO flag if player is not left with 1 card
  if (hand.length !== 1) {
    delete st.unoCalled[playerId];
  }

  let log = `${nameOf(playerId)} played ${COLOR_META[f.c].name} ${labelForValue(f.v)}.`;

  // Check if player emptied their hand!
  if (hand.length === 0) {
    const scores = { ...scoresIn };
    let roundPts = 0;
    for (const id of st.order) {
      if (id !== playerId) roundPts += scoreHand(st.hands[id], st.side);
    }
    scores[playerId] = (scores[playerId] || 0) + roundPts;
    const goalNum = goal === "round1" ? null : Number(goal);
    const matchOver = goalNum === null || scores[playerId] >= goalNum;

    return {
      phase: matchOver ? "over" : "round_over",
      scores,
      winner: matchOver ? nameOf(playerId) : null,
      log: `${nameOf(playerId)} went out! +${roundPts} pts from remaining hands.`,
      uf: {
        ...st,
        roundPts,
        roundWinner: playerId
      }
    };
  }

  // Apply card effect
  let step = 1;
  const n = st.order.length;

  if (f.c === "w") {
    st.color = chosenColor;
    log = `${nameOf(playerId)} played ${subLabelForValue(f.v)} and chose ${COLOR_META[chosenColor].name}!`;
  } else {
    st.color = f.c;
  }

  if (f.v === "flip") {
    st.side = st.side === "dark" ? "light" : "dark";
    const newTop = faceOf(card, st.side);
    st.color = newTop.c === "w" ? getColorsForSide(st.side)[0] : newTop.c;
    log = `${nameOf(playerId)} played FLIP! Entire table flipped to the ${st.side === "dark" ? "DARK SIDE" : "LIGHT SIDE"} (${COLOR_META[st.color].name})!`;
  } else if (f.v === "rev") {
    st.dir *= -1;
    if (n === 2) {
      step = 2; // In 2-player, Reverse acts as Skip
      log = `${nameOf(playerId)} played Reverse — goes again!`;
    } else {
      log = `${nameOf(playerId)} reversed the turn order!`;
    }
  } else if (f.v === "skip") {
    step = 2;
    const skipped = st.order[nextIndex(st.order, st.turn, st.dir, 1)];
    log = `${nameOf(playerId)} skipped ${nameOf(skipped)}!`;
  } else if (f.v === "ska") {
    step = 0; // Skip Everyone -> same player goes again
    log = `${nameOf(playerId)} played SKIP ALL — goes again!`;
  } else if (f.v === "d1") {
    const victim = st.order[nextIndex(st.order, st.turn, st.dir, 1)];
    const pulled = drawFromDeck(st, 1);
    st.hands[victim].push(...pulled);
    delete st.unoCalled[victim];
    step = 2;
    log = `${nameOf(playerId)} hit ${nameOf(victim)} with +1!`;
  } else if (f.v === "d5") {
    const victim = st.order[nextIndex(st.order, st.turn, st.dir, 1)];
    const pulled = drawFromDeck(st, 5);
    st.hands[victim].push(...pulled);
    delete st.unoCalled[victim];
    step = 2;
    log = `${nameOf(playerId)} slammed ${nameOf(victim)} with +5!`;
  } else if (f.v === "wd2") {
    const victim = st.order[nextIndex(st.order, st.turn, st.dir, 1)];
    const pulled = drawFromDeck(st, 2);
    st.hands[victim].push(...pulled);
    delete st.unoCalled[victim];
    step = 2;
    log = `${nameOf(playerId)} chose ${COLOR_META[chosenColor].name} — ${nameOf(victim)} draws 2!`;
  } else if (f.v === "wdc") {
    const victim = st.order[nextIndex(st.order, st.turn, st.dir, 1)];
    let pulledCount = 0;
    const maxDraw = Math.min(20, st.deck.length + Math.max(0, st.discard.length - 1));
    while (pulledCount < maxDraw) {
      const pulled = drawFromDeck(st, 1);
      if (!pulled.length) break;
      st.hands[victim].push(pulled[0]);
      pulledCount += 1;
      if (faceOf(pulled[0], st.side).c === chosenColor) break;
    }
    delete st.unoCalled[victim];
    step = 2;
    log = `${nameOf(playerId)} picked ${COLOR_META[chosenColor].name} — ${nameOf(victim)} drew ${pulledCount} card${pulledCount === 1 ? "" : "s"}!`;
  }

  st.turn = nextIndex(st.order, st.turn, st.dir, step);

  return {
    log,
    uf: {
      ...st,
      roundPts: 0,
      roundWinner: null
    }
  };
}

function drawTurnCard(ctx) {
  const { room, my, nameOf } = ctx;
  const st = getUnoState(room.uf || {});
  if (st.order[st.turn] !== my || st.drawnCardId !== null) return;

  const pulled = drawFromDeck(st, 1);
  if (!pulled.length) {
    st.turn = nextIndex(st.order, st.turn, st.dir, 1);
    ctx.updateRoom({ uf: st, log: "Deck is empty — turn passed." });
    return;
  }
  const newCard = pulled[0];
  st.hands[my].push(newCard);
  delete st.unoCalled[my];

  const topFace = faceOf(st.discard[st.discard.length - 1], st.side);
  if (canPlayCard(newCard, st.side, st.color, topFace.v)) {
    st.drawnCardId = newCard.i;
    ctx.updateRoom({
      uf: st,
      log: `${nameOf(my)} drew a playable card — play it or pass.`
    });
  } else {
    st.drawnCardId = null;
    st.turn = nextIndex(st.order, st.turn, st.dir, 1);
    ctx.updateRoom({
      uf: st,
      log: `${nameOf(my)} drew a card and passed.`
    });
  }
}

function passAfterDraw(ctx) {
  const { room, my, nameOf } = ctx;
  const st = getUnoState(room.uf || {});
  if (st.order[st.turn] !== my || st.drawnCardId === null) return;
  st.drawnCardId = null;
  st.turn = nextIndex(st.order, st.turn, st.dir, 1);
  ctx.updateRoom({
    uf: st,
    log: `${nameOf(my)} kept the drawn card and passed.`
  });
}

function callUno(ctx) {
  const { room, my, nameOf } = ctx;
  const st = getUnoState(room.uf || {});
  const count = (st.hands[my] || []).length;
  if (count > 2 || st.unoCalled[my]) return;
  ctx.updateRoom({
    [`uf/unoCalled/${my}`]: true,
    log: `${nameOf(my)} called UNO!`
  });
}

function catchUno(ctx, targetId) {
  const { room, my, nameOf } = ctx;
  const st = getUnoState(room.uf || {});
  if ((st.hands[targetId] || []).length !== 1 || st.unoCalled[targetId]) return;
  const pulled = drawFromDeck(st, 2);
  st.hands[targetId].push(...pulled);
  delete st.unoCalled[targetId];
  ctx.updateRoom({
    uf: st,
    log: `${nameOf(my)} caught ${nameOf(targetId)} forgetting UNO! +2 penalty cards!`
  });
}

function renderCardVisual(face, side, isBtn, playable, onClick, isDrawn) {
  const cls =
    `uf-card side-${side} col-${face.c}` +
    (isBtn ? " clickable" : "") +
    (playable ? " playable" : "") +
    (isDrawn ? " drawn" : "");
  const node = el(isBtn ? "button" : "div", null, cls, onClick);
  if (isBtn) {
    node.type = "button";
    node.disabled = !playable;
  }
  const lbl = labelForValue(face.v);
  const sub = subLabelForValue(face.v);
  node.append(
    el("span", lbl, "uf-pip-tl"),
    el("span", null, "uf-oval"),
    el("span", lbl, "uf-center" + (lbl.length >= 4 ? " sm" : ""))
  );
  if (sub) node.append(el("span", sub, "uf-sub"));
  node.append(el("span", lbl, "uf-pip-br"));
  return node;
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const uf = room.uf || {};
  const st = getUnoState(uf);
  const goal = String(room.options?.goal || "round1");

  if (room.phase === "round_over") {
    const rw = uf.roundWinner;
    container.append(
      el("div", `Round ${room.round || 1} Complete`, "phase-tag"),
      el("h2", `${rw ? nameOf(rw) : "Someone"} wins the round!`),
      el("p", room.log, "callout callout-good"),
      el("h3", goal === "round1" ? "Final Standings" : `Standings (Goal: ${goal} pts)`, "section-head"),
      leaderboard(playerIds, room.scores || {}, nameOf, [my])
    );
    if (isHost) {
      const btn = el("button", `Start Round ${(room.round || 1) + 1}`, "btn go", () => {
        pendingWildCardId = null;
        const startSide = room.options?.startSide === "dark" ? "dark" : "light";
        ctx.updateRoom(dealRoundState(playerIds, startSide, room.scores || {}, (room.round || 1) + 1));
      });
      btn.type = "button";
      container.append(btn);
    } else {
      container.append(el("p", "Waiting for host to deal the next round…", "note center"));
    }
    return;
  }

  if (room.phase === "over") {
    container.append(
      el("div", "Game Over", "phase-tag"),
      el("h2", `${room.winner} wins!`),
      el("p", room.log, "callout callout-gold"),
      leaderboard(playerIds, room.scores || {}, nameOf, [my])
    );
    if (isHost) {
      const btn = el("button", "Back to lobby", "btn go", () => playAgain(ctx));
      btn.type = "button";
      container.append(btn);
    } else {
      container.append(el("p", "Waiting for the host to start again…", "note center"));
    }
    return;
  }

  // Active play phase
  const currentId = st.order[st.turn];
  const isMyTurn = currentId === my;
  const topCard = st.discard[st.discard.length - 1];
  const topFace = topCard ? faceOf(topCard, st.side) : { c: "r", v: "1" };
  const myHand = st.hands[my] || [];

  const root = el("div", null, `uf-game mode-${st.side}`);

  // Side banner & Direction
  const sideBar = el("div", null, `uf-side-bar side-${st.side}`);
  sideBar.append(
    el("span", st.side === "dark" ? "DARK SIDE" : "LIGHT SIDE", "uf-side-badge"),
    el("span", `Turn: ${nameOf(currentId)}${isMyTurn ? " (You!)" : ""}`, "uf-turn-label"),
    el("span", st.dir === 1 ? "↻ Clockwise" : "↺ Reverse", "uf-dir-badge")
  );
  root.append(sideBar);

  // Opponents strip
  const oppStrip = el("div", null, "uf-opponents");
  st.order.forEach((id) => {
    if (id === my) return;
    const cnt = (st.hands[id] || []).length;
    const isCur = id === currentId;
    const catchable = cnt === 1 && !st.unoCalled[id];
    const chip = el("div", null, "uf-opp" + (isCur ? " active" : "") + (catchable ? " catchable" : ""));
    chip.append(
      el("span", nameOf(id), "uf-opp-name"),
      el("span", `${cnt} card${cnt === 1 ? "" : "s"}`, "uf-opp-count")
    );
    if (cnt === 1 && st.unoCalled[id]) chip.append(el("span", "UNO!", "badge badge-gold"));
    if (catchable) {
      const catchBtn = el("button", "Catch! (+2)", "uf-catch-btn", () => catchUno(ctx, id));
      catchBtn.type = "button";
      chip.append(catchBtn);
    }
    oppStrip.append(chip);
  });
  root.append(oppStrip);

  // Log message
  if (room.log) {
    root.append(el("p", room.log, "uf-log"));
  }

  // Table center: Draw pile + Top Discard + Active Color Indicator
  const table = el("div", null, "uf-table");

  const drawBtn = el(
    "button",
    null,
    `uf-deck side-${st.side}` + (isMyTurn && st.drawnCardId === null ? " ready" : ""),
    () => drawTurnCard(ctx)
  );
  drawBtn.type = "button";
  drawBtn.disabled = !(isMyTurn && st.drawnCardId === null);
  drawBtn.append(
    el("span", "DRAW", "uf-deck-title"),
    el("span", `${st.deck.length} left`, "uf-deck-count")
  );

  const discardWrap = el("div", null, "uf-discard-wrap");
  discardWrap.append(renderCardVisual(topFace, st.side, false, false, null, false));

  const colorInfo = el("div", null, "uf-color-pill");
  colorInfo.append(
    el("span", "", `uf-swatch col-${st.color}`),
    el("span", `Color: ${COLOR_META[st.color]?.name || st.color}`)
  );

  table.append(drawBtn, discardWrap, colorInfo);
  root.append(table);

  // Wild color chooser (when player tapped a Wild card)
  if (isMyTurn && pendingWildCardId !== null) {
    const stillHas = myHand.some((c) => c.i === pendingWildCardId);
    if (!stillHas) {
      pendingWildCardId = null;
    } else {
      const modal = el("div", null, "uf-wild-picker");
      modal.append(el("strong", `Pick a ${st.side === "dark" ? "Dark" : "Light"} color:`));
      const row = el("div", null, "uf-color-row");
      getColorsForSide(st.side).forEach((c) => {
        const b = el("button", COLOR_META[c].name, `uf-color-btn col-${c}`, () => {
          const cid = pendingWildCardId;
          pendingWildCardId = null;
          const res = applyPlay(room.uf, my, cid, c, nameOf, goal, room.scores || {});
          if (res) ctx.updateRoom(res);
        });
        b.type = "button";
        row.append(b);
      });
      const cancel = el("button", "Cancel", "btn ghost", () => {
        pendingWildCardId = null;
        ctx.rerender();
      });
      cancel.type = "button";
      modal.append(row, cancel);
      root.append(modal);
    }
  }

  // Action bar (Pass after draw / Call UNO)
  const actions = el("div", null, "uf-actions");
  if (isMyTurn && st.drawnCardId !== null) {
    const passBtn = el("button", "Keep card & pass turn", "btn ghost", () => passAfterDraw(ctx));
    passBtn.type = "button";
    actions.append(passBtn);
  }
  if (myHand.length <= 2 && !st.unoCalled[my]) {
    const unoBtn = el("button", "Call UNO!", "btn go uf-uno-btn", () => callUno(ctx));
    unoBtn.type = "button";
    actions.append(unoBtn);
  } else if (myHand.length <= 2 && st.unoCalled[my]) {
    actions.append(el("span", "You called UNO!", "badge badge-gold"));
  }
  if (actions.children.length) root.append(actions);

  // Player's own hand
  const handHead = el("div", null, "section-row");
  handHead.append(
    el("h3", `Your hand (${myHand.length})`, "section-head"),
    el("span", isMyTurn ? "Tap a glowing card to play" : `Waiting for ${nameOf(currentId)}`, "section-meta" + (isMyTurn ? " ready" : ""))
  );
  root.append(handHead);

  const handGrid = el("div", null, "uf-hand");
  myHand.forEach((card) => {
    const f = faceOf(card, st.side);
    const matchesRule = canPlayCard(card, st.side, st.color, topFace.v);
    const allowedNow = isMyTurn && matchesRule && (st.drawnCardId === null || st.drawnCardId === card.i);
    const cardEl = renderCardVisual(
      f,
      st.side,
      true,
      allowedNow,
      () => {
        if (f.c === "w") {
          pendingWildCardId = card.i;
          ctx.rerender();
        } else {
          pendingWildCardId = null;
          playSfx("card");
          const res = applyPlay(room.uf, my, card.i, null, nameOf, goal, room.scores || {});
          if (res) {
            ctx.updateRoom(res);
            if (res.phase === "round_over" || res.phase === "over") {
              playSfx("win");
              if (res.uf?.roundWinner && ctx.postEvent) ctx.postEvent(`${nameOf(res.uf.roundWinner)} won the UNO Flip round!`);
              if (res.uf?.roundWinner && ctx.recordWin) ctx.recordWin([res.uf.roundWinner], { [res.uf.roundWinner]: 20 });
            }
          }
        }
      },
      st.drawnCardId === card.i
    );
    handGrid.append(cardEl);
  });
  root.append(handGrid);

  container.append(root);
}

export function getTurnInfo(room) {
  const uf = room?.uf;
  if (!uf || room.phase !== "play" || !Array.isArray(uf.order)) return null;
  const uid = uf.order[uf.turn || 0];
  if (!uid) return null;
  return {
    playerId: uid,
    key: `uf:${uf.turn}:${uf.discard?.length || 0}:${uf.drawnCardId ?? "n"}:${uf.side}`,
    label: "Your UNO Flip turn!"
  };
}

export async function runBotTurn(ctx, botId) {
  const { room, nameOf } = ctx;
  if (room?.phase !== "play" || !room.uf) return;
  const st = getUnoState(room.uf);
  if (st.order[st.turn] !== botId) return;
  const goal = room.options?.goal || "round1";
  const topFace = faceOf(st.discard[st.discard.length - 1], st.side);
  const hand = st.hands[botId] || [];
  const playable = hand.filter((c) => {
    if (st.drawnCardId !== null && c.i !== st.drawnCardId) return false;
    return canPlayCard(c, st.side, st.color, topFace.v);
  });

  if (playable.length) {
    const pick = playable[0];
    const pf = faceOf(pick, st.side);
    const chosenColor = pf.c === "w" ? getColorsForSide(st.side)[0] : null;
    if (hand.length === 2) st.unoCalled[botId] = true;
    const res = applyPlay(st, botId, pick.i, chosenColor, nameOf, goal, room.scores || {});
    if (res) {
      await ctx.updateRoom(res);
      if (res.phase === "round_over" || res.phase === "over") {
        if (res.uf?.roundWinner && ctx.postEvent) ctx.postEvent(`${nameOf(res.uf.roundWinner)} won the UNO Flip round!`);
        if (res.uf?.roundWinner && ctx.recordWin) ctx.recordWin([res.uf.roundWinner], { [res.uf.roundWinner]: 20 });
      }
      return;
    }
  }
  if (st.drawnCardId !== null) {
    st.drawnCardId = null;
    st.turn = nextIndex(st.order, st.turn, st.dir, 1);
    await ctx.updateRoom({ uf: st, log: `${nameOf(botId)} kept the card and passed.` });
    return;
  }
  const pulled = drawFromDeck(st, 1);
  if (pulled.length) {
    st.hands[botId].push(pulled[0]);
    delete st.unoCalled[botId];
  }
  st.turn = nextIndex(st.order, st.turn, st.dir, 1);
  await ctx.updateRoom({ uf: st, log: `${nameOf(botId)} drew a card.` });
}

export async function skipTurn(ctx) {
  const { room, nameOf } = ctx;
  if (room?.phase !== "play" || !room.uf) return;
  const st = getUnoState(room.uf);
  const skipped = st.order[st.turn];
  st.drawnCardId = null;
  st.turn = nextIndex(st.order, st.turn, st.dir, 1);
  await ctx.updateRoom({ uf: st, log: `${nameOf(skipped)}'s turn was skipped.` });
}
