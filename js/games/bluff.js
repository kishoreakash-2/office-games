import { el, shuffle, optionChips } from "../utils.js";
import { playSfx } from "../sound.js";

const BLUFF_ART = "./assets/bluff_card.svg";

export const meta = {
  id: "bluff",
  name: "Bluff",
  tag: "Cheat · 7 of Spades Start",
  shortDesc: "Equal cards dealt from 1–3 decks. Drop cards claiming rank & suit (e.g. 3 × 7 of Hearts) — or call BLUFF! Starts with 7♠.",
  cover: BLUFF_ART,
  minPlayers: 2,
  maxPlayers: 12,
  supportsBots: true,
  accent: "#c92a3e",
  icon: `<rect x="4" y="4" width="11" height="16" rx="2"/><rect x="9" y="4" width="11" height="16" rx="2"/><path d="M14.5 9.5l2 2.5-2 2.5-2-2.5z"/>`,
  rules: [
    "Choose 1, 2, or 3 standard decks. Everyone is dealt an equal number of cards (always containing 7♠).",
    "Whoever holds 7 of Spades (7♠) opens the game claiming 7 of Spades.",
    "On your turn: drop 1+ face-down cards matching the active claim (tell the truth or bluff!), pass, or challenge the previous player.",
    "Challenge ('Lies! / BLUFF!'): the previous player's dropped cards flip face-up. If ANY card doesn't match the claim, the liar takes the entire table pile; if ALL match, the challenger takes it!",
    "The winner of the challenge (or last dropper if everyone else passes) leads a new pile with any rank & suit. First to empty their hand wins!"
  ],
  defaultOptions: {
    decks: 1
  }
};

export const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
export const SUITS = [
  { code: "S", sym: "♠", name: "Spades", red: false },
  { code: "H", sym: "♥", name: "Hearts", red: true },
  { code: "D", sym: "♦", name: "Diamonds", red: true },
  { code: "C", sym: "♣", name: "Clubs", red: false }
];
const SUIT_MAP = Object.fromEntries(SUITS.map((s) => [s.code, s]));
const RANK_ORDER = Object.fromEntries(RANKS.map((r, i) => [r, i]));
const SUIT_ORDER = Object.fromEntries(SUITS.map((s, i) => [s.code, i]));

// Local UI state for card selection and new-lead claim picker
let selectedIds = new Set();
let leadRank = "7";
let leadSuit = "S";
let uiKey = null;

export function suitInfo(code) {
  return SUIT_MAP[code] || SUITS[0];
}

export function formatClaim(count, rank, suit) {
  const s = suitInfo(suit);
  return `${count} × ${rank} of ${s.name} (${s.sym})`;
}

export function sortHand(hand) {
  return (Array.isArray(hand) ? hand.slice() : []).sort((a, b) => {
    const sd = (SUIT_ORDER[a.s] ?? 9) - (SUIT_ORDER[b.s] ?? 9);
    if (sd !== 0) return sd;
    const rd = (RANK_ORDER[a.r] ?? 99) - (RANK_ORDER[b.r] ?? 99);
    if (rd !== 0) return rd;
    return (a.i ?? 0) - (b.i ?? 0);
  });
}

export function buildDecks(deckCount = 1) {
  const count = Math.max(1, Math.min(3, Number(deckCount) || 1));
  const cards = [];
  let id = 0;
  for (let d = 0; d < count; d++) {
    for (const s of SUITS) {
      for (const r of RANKS) {
        cards.push({ i: id++, r, s: s.code });
      }
    }
  }
  return shuffle(cards);
}

/**
 * Deals equal number of cards to every player from 1–3 decks.
 * Guarantees at least one 7 of Spades (7♠) is included in the dealt cards.
 */
export function dealEqualHands(playerIds, deckCount = 1) {
  const n = playerIds.length;
  const full = buildDecks(deckCount);
  const perPlayer = Math.floor(full.length / n);
  const dealtCount = perPlayer * n;
  const leftoverCount = full.length - dealtCount;

  // Ensure a 7 of Spades is inside the dealt portion [0, dealtCount)
  let sevenSpadeIdx = full.findIndex((c) => c.r === "7" && c.s === "S");
  if (sevenSpadeIdx >= dealtCount) {
    const swapWith = Math.floor(Math.random() * dealtCount);
    [full[swapWith], full[sevenSpadeIdx]] = [full[sevenSpadeIdx], full[swapWith]];
    sevenSpadeIdx = swapWith;
  }

  const hands = {};
  playerIds.forEach((id) => (hands[id] = []));
  for (let k = 0; k < dealtCount; k++) {
    const owner = playerIds[k % n];
    hands[owner].push(full[k]);
  }
  playerIds.forEach((id) => {
    hands[id] = sortHand(hands[id]);
  });

  const starterId = playerIds[sevenSpadeIdx % n];
  return { hands, perPlayer, leftoverCount, starterId };
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Number of decks",
      [
        { value: 1, label: "1 deck (52)" },
        { value: 2, label: "2 decks (104)" },
        { value: 3, label: "3 decks (156)" }
      ],
      Number(opts.decks || 1),
      (v) => onChange({ decks: v })
    )
  );
  return wrap;
}

function nextIndex(order, idx, step = 1) {
  const n = order.length;
  return (((idx + step) % n) + n) % n;
}

function getState(bf) {
  const order = Array.isArray(bf.order) ? bf.order.slice() : [];
  const table = Array.isArray(bf.table) ? bf.table.slice() : [];
  const hands = {};
  for (const id of order) {
    hands[id] = Array.isArray(bf.hands?.[id]) ? bf.hands[id].slice() : [];
  }
  const lastDrop = bf.lastDrop
    ? {
        by: bf.lastDrop.by,
        count: bf.lastDrop.count || 0,
        cards: Array.isArray(bf.lastDrop.cards) ? bf.lastDrop.cards.slice() : []
      }
    : null;
  const claim = bf.claim ? { rank: bf.claim.rank, suit: bf.claim.suit } : null;
  const reveal = bf.reveal
    ? {
        challenger: bf.reveal.challenger,
        accused: bf.reveal.accused,
        claim: bf.reveal.claim,
        cards: Array.isArray(bf.reveal.cards) ? bf.reveal.cards.slice() : [],
        lied: Boolean(bf.reveal.lied),
        taker: bf.reveal.taker,
        pileSize: bf.reveal.pileSize || 0,
        nextLeader: bf.reveal.nextLeader
      }
    : null;
  return {
    order,
    turn: bf.turn || 0,
    hands,
    table,
    claim,
    lastDrop,
    passes: bf.passes || 0,
    opening: Boolean(bf.opening),
    reveal,
    accepts: { ...(bf.accepts || {}) },
    discards: bf.discards || 0,
    matchId: bf.matchId || 0,
    perPlayer: bf.perPlayer || 0,
    leftoverCount: bf.leftoverCount || 0
  };
}

export function start(ctx) {
  const { playerIds, room, nameOf } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Bluff.`);
    return;
  }
  if (playerIds.length > meta.maxPlayers) {
    ctx.setMsg(`Bluff supports up to ${meta.maxPlayers} players.`);
    return;
  }

  const decks = Number(room.options?.decks || 1);
  const order = shuffle(playerIds);
  const { hands, perPlayer, leftoverCount, starterId } = dealEqualHands(order, decks);
  const startTurn = Math.max(0, order.indexOf(starterId));

  selectedIds = new Set();
  leadRank = "7";
  leadSuit = "S";
  uiKey = null;

  const extra = leftoverCount ? ` (${leftoverCount} leftover set aside)` : "";
  ctx.setMsg("");
  ctx.updateRoom({
    phase: "play",
    round: 1,
    winner: null,
    log: `${perPlayer} cards each from ${decks} deck${decks === 1 ? "" : "s"}${extra}. ${nameOf(starterId)} holds 7♠ and starts!`,
    bf: {
      matchId: Date.now(),
      order,
      turn: startTurn,
      hands,
      table: [],
      claim: { rank: "7", suit: "S" },
      lastDrop: null,
      passes: 0,
      opening: true,
      reveal: null,
      accepts: {},
      discards: 0,
      perPlayer,
      leftoverCount
    }
  });
}

export function playAgain(ctx) {
  selectedIds = new Set();
  leadRank = "7";
  leadSuit = "S";
  uiKey = null;
  ctx.updateRoom({
    phase: "lobby",
    bf: null,
    winner: null,
    round: null,
    log: ""
  });
}

export function applyDrop(bf, playerId, cardIds, claimRank, claimSuit, nameOf) {
  const st = getState(bf);
  if (st.order[st.turn] !== playerId) return null;
  if (!Array.isArray(cardIds) || cardIds.length === 0) return null;

  const hand = st.hands[playerId] || [];
  const chosenSet = new Set(cardIds);
  const dropped = hand.filter((c) => chosenSet.has(c.i));
  if (dropped.length !== chosenSet.size || dropped.length === 0) return null;

  // Determine claim for this drop
  let activeClaim = st.claim;
  if (st.opening) {
    activeClaim = { rank: "7", suit: "S" };
  } else if (!activeClaim) {
    if (!RANKS.includes(claimRank) || !SUIT_MAP[claimSuit]) return null;
    activeClaim = { rank: claimRank, suit: claimSuit };
  }

  // Remove dropped cards from player's hand and place face-down on table
  st.hands[playerId] = sortHand(hand.filter((c) => !chosenSet.has(c.i)));
  st.table.push(...dropped);
  st.claim = activeClaim;
  st.lastDrop = {
    by: playerId,
    count: dropped.length,
    cards: dropped
  };
  st.opening = false;
  st.passes = 0;
  st.accepts = {};
  st.reveal = null;

  const dropText = `${nameOf(playerId)} dropped ${formatClaim(dropped.length, activeClaim.rank, activeClaim.suit)}.`;

  // If player emptied their hand, pause for final Bluff check before awarding victory!
  if (st.hands[playerId].length === 0) {
    return {
      phase: "last_check",
      log: `${dropText} ${nameOf(playerId)} has 0 cards left — challenge now or accept the win!`,
      bf: st
    };
  }

  st.turn = nextIndex(st.order, st.turn, 1);
  return {
    phase: "play",
    log: dropText,
    bf: st
  };
}

export function applyChallenge(bf, challengerId, nameOf) {
  const st = getState(bf);
  if (!st.lastDrop || !st.claim) return null;
  if (st.lastDrop.by === challengerId) return null;

  const accusedId = st.lastDrop.by;
  const { rank, suit } = st.claim;
  const flipped = st.lastDrop.cards;
  const lied = flipped.some((c) => c.r !== rank || c.s !== suit);
  const takerId = lied ? accusedId : challengerId;
  const nextLeader = lied ? challengerId : accusedId;
  const pileSize = st.table.length;

  // Give entire table pile to the loser of the challenge
  st.hands[takerId] = sortHand((st.hands[takerId] || []).concat(st.table));
  st.table = [];
  st.passes = 0;
  st.accepts = {};
  st.reveal = {
    challenger: challengerId,
    accused: accusedId,
    claim: { rank, suit },
    cards: flipped,
    lied,
    taker: takerId,
    pileSize,
    nextLeader
  };
  st.claim = null;
  st.lastDrop = null;
  st.turn = Math.max(0, st.order.indexOf(nextLeader));

  const log = lied
    ? `BLUFF! ${nameOf(accusedId)} lied! They take all ${pileSize} card${pileSize === 1 ? "" : "s"}. ${nameOf(nextLeader)} leads next.`
    : `TRUE! ${nameOf(accusedId)} told the truth! ${nameOf(challengerId)} takes all ${pileSize} card${pileSize === 1 ? "" : "s"}. ${nameOf(nextLeader)} leads next.`;

  return {
    phase: "reveal",
    log,
    bf: st
  };
}

export function applyPass(bf, playerId, nameOf) {
  const st = getState(bf);
  if (st.order[st.turn] !== playerId) return null;
  if (!st.lastDrop || st.opening) return null;

  st.passes += 1;
  const othersCount = Math.max(1, st.order.length - 1);
  if (st.passes >= othersCount) {
    // Everyone passed -> clear pile cleanly and let last dropper lead fresh!
    const cleared = st.table.length;
    const leaderId = st.lastDrop.by;
    st.discards += cleared;
    st.table = [];
    st.claim = null;
    st.lastDrop = null;
    st.passes = 0;
    st.turn = Math.max(0, st.order.indexOf(leaderId));
    return {
      phase: "play",
      log: `Everyone passed — ${cleared} card${cleared === 1 ? "" : "s"} cleared! ${nameOf(leaderId)} starts a new claim.`,
      bf: st
    };
  }

  st.turn = nextIndex(st.order, st.turn, 1);
  return {
    phase: "play",
    log: `${nameOf(playerId)} passed.`,
    bf: st
  };
}

export function applyContinueReveal(bf, nameOf) {
  const st = getState(bf);
  const rev = st.reveal;
  if (!rev) return null;

  // Did the accused empty their hand AND tell the truth? They win!
  const accusedHandLen = (st.hands[rev.accused] || []).length;
  if (!rev.lied && accusedHandLen === 0) {
    return {
      phase: "over",
      winner: nameOf(rev.accused),
      log: `${nameOf(rev.accused)} cleared their hand honestly and wins Bluff!`,
      bf: { ...st, reveal: null }
    };
  }

  return {
    phase: "play",
    log: `${nameOf(rev.nextLeader)} starts a new round — pick any rank & suit!`,
    bf: { ...st, reveal: null }
  };
}

export function applyAcceptWin(bf, playerId, nameOf, forceAccept = false) {
  const st = getState(bf);
  if (!st.lastDrop) return null;
  const finisher = st.lastDrop.by;
  if (playerId === finisher && !forceAccept) return null;

  st.accepts[playerId] = true;
  const others = st.order.filter((id) => id !== finisher);
  const allAccepted = forceAccept || others.every((id) => st.accepts[id]);

  if (allAccepted) {
    return {
      phase: "over",
      winner: nameOf(finisher),
      log: `${nameOf(finisher)} emptied their hand and wins Bluff!`,
      bf: st
    };
  }
  return {
    phase: "last_check",
    log: `${nameOf(playerId)} accepted ${nameOf(finisher)}'s final drop (${Object.keys(st.accepts).length}/${others.length}).`,
    bf: st
  };
}

function makeCardFace(card, opts = {}) {
  const s = suitInfo(card.s);
  const cls =
    "bf-card" +
    (s.red ? " is-red" : " is-blk") +
    (opts.clickable ? " clickable" : "") +
    (opts.selected ? " on" : "") +
    (opts.badge === "ok" ? " match-ok" : opts.badge === "bad" ? " match-bad" : "");
  const node = el(opts.clickable ? "button" : "div", null, cls, opts.onClick);
  if (opts.clickable) node.type = "button";
  node.append(
    el("span", card.r, "bf-rank-tl"),
    el("span", s.sym, "bf-suit-tl"),
    el("span", s.sym, "bf-suit-center"),
    el("span", card.r, "bf-rank-br")
  );
  return node;
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const bf = room.bf || {};
  const st = getState(bf);

  // Sync local selection UI key when turn or table changes
  const nextKey = `${ctx.code}-${st.matchId}-${room.phase}-${st.turn}-${st.table.length}`;
  if (uiKey !== nextKey) {
    uiKey = nextKey;
    selectedIds = new Set();
    if (st.opening) {
      leadRank = "7";
      leadSuit = "S";
    }
  }

  // ===== GAME OVER =====
  if (room.phase === "over") {
    container.append(
      el("div", "Game Over", "phase-tag"),
      el("h2", `${room.winner} wins!`),
      el("p", room.log, "callout callout-gold")
    );
    const counts = {};
    playerIds.forEach((id) => (counts[id] = (st.hands[id] || []).length));
    // Lower cards left is better — render clean custom list
    const list = el("div", null, "reveal-list");
    playerIds
      .slice()
      .sort((a, b) => (counts[a] || 0) - (counts[b] || 0))
      .forEach((id, idx) => {
        const c = counts[id] || 0;
        const row = el("div", null, "reveal-row" + (c === 0 ? " bf-winner-row" : ""));
        const left = el("div", null, "reveal-left");
        left.append(
          el("span", `#${idx + 1}`, "lb-rank"),
          el("span", nameOf(id), "reveal-name")
        );
        row.append(
          left,
          el("span", c === 0 ? "0 cards · WINNER" : `${c} card${c === 1 ? "" : "s"} left`, c === 0 ? "badge badge-gold" : "badge badge-soft")
        );
        list.append(row);
      });
    container.append(list);

    if (isHost) {
      const btn = el("button", "Back to lobby", "btn go", () => playAgain(ctx));
      btn.type = "button";
      container.append(btn);
    } else {
      container.append(el("p", "Waiting for the host to start again…", "note center"));
    }
    return;
  }

  const root = el("div", null, "bf-game");

  // ===== REVEAL (Cards flipped after Challenge!) =====
  if (room.phase === "reveal" && st.reveal) {
    const rev = st.reveal;
    const claimText = formatClaim(rev.cards.length, rev.claim.rank, rev.claim.suit);
    root.append(
      el("div", rev.lied ? "Bluff Caught!" : "Truth Proven!", "phase-tag"),
      el("h2", rev.lied ? `${nameOf(rev.accused)} lied!` : `${nameOf(rev.accused)} told the truth!`),
      el("p", room.log, "callout " + (rev.lied ? "callout-danger" : "callout-good"))
    );

    const cardBox = el("section", null, "surface bf-reveal-box");
    cardBox.append(
      el("p", `Claimed: ${claimText} · Challenged by ${nameOf(rev.challenger)}`, "note center")
    );
    const row = el("div", null, "bf-reveal-cards");
    rev.cards.forEach((c) => {
      const ok = c.r === rev.claim.rank && c.s === rev.claim.suit;
      row.append(makeCardFace(c, { badge: ok ? "ok" : "bad" }));
    });
    cardBox.append(row);
    root.append(cardBox);

    if (isHost || my === rev.nextLeader || my === rev.challenger) {
      const btn = el("button", "Continue game", "btn go", () => {
        const res = applyContinueReveal(room.bf, nameOf);
        if (res) ctx.updateRoom(res);
      });
      btn.type = "button";
      root.append(btn);
    } else {
      root.append(el("p", `Waiting for ${nameOf(rev.nextLeader)} or host to continue…`, "note center"));
    }
    container.append(root);
    return;
  }

  // ===== LAST CHECK (Someone played their final card!) =====
  if (room.phase === "last_check" && st.lastDrop && st.claim) {
    const finisher = st.lastDrop.by;
    const isFinisher = my === finisher;
    const others = st.order.filter((id) => id !== finisher);
    const acceptedCount = others.filter((id) => st.accepts[id]).length;

    root.append(
      el("div", "Final Card Check!", "phase-tag"),
      el("h2", `${nameOf(finisher)} played their last card!`),
      el("p", room.log, "callout callout-gold")
    );

    const tableCard = el("section", null, "surface bf-table-box");
    tableCard.append(
      el("strong", `Claimed: ${formatClaim(st.lastDrop.count, st.claim.rank, st.claim.suit)}`, "bf-claim-big"),
      el("span", `Total pile: ${st.table.length} cards`, "note center")
    );
    root.append(tableCard);

    if (!isFinisher) {
      const act = el("div", null, "share-row");
      const chalBtn = el("button", "Call BLUFF! (Flip cards)", "btn go", () => {
        const res = applyChallenge(room.bf, my, nameOf);
        if (res) ctx.updateRoom(res);
      });
      chalBtn.type = "button";
      const accBtn = el(
        "button",
        st.accepts[my] ? "Accepted" : "Accept Win",
        "btn ghost",
        () => {
          const res = applyAcceptWin(room.bf, my, nameOf, false);
          if (res) ctx.updateRoom(res);
        }
      );
      accBtn.type = "button";
      accBtn.disabled = Boolean(st.accepts[my]);
      act.append(chalBtn, accBtn);
      root.append(act);
    } else {
      root.append(el("p", `Waiting for others to challenge or accept (${acceptedCount}/${others.length} accepted)…`, "note center"));
    }

    if (isHost && isFinisher) {
      const hostBar = el("div", null, "host-bar");
      const endBtn = el("button", "Confirm win now (no challenge)", "btn ghost", () => {
        const res = applyAcceptWin(room.bf, my, nameOf, true);
        if (res) ctx.updateRoom(res);
      });
      endBtn.type = "button";
      hostBar.append(endBtn);
      root.append(hostBar);
    }
    container.append(root);
    return;
  }

  // ===== ACTIVE PLAY PHASE =====
  const currentId = st.order[st.turn];
  const isMyTurn = currentId === my;
  const myHand = sortHand(st.hands[my] || []);
  const needNewLead = !st.opening && !st.claim;
  const activeRank = st.opening ? "7" : st.claim ? st.claim.rank : leadRank;
  const activeSuit = st.opening ? "S" : st.claim ? st.claim.suit : leadSuit;
  const canChallenge = Boolean(st.lastDrop && st.claim && st.lastDrop.by !== my);

  // Header & Players strip
  const topStrip = el("div", null, "bf-status-bar");
  topStrip.append(
    el("span", `Turn: ${nameOf(currentId)}${isMyTurn ? " (You!)" : ""}`, "uf-turn-label"),
    el("span", `Pile: ${st.table.length} card${st.table.length === 1 ? "" : "s"}`, "badge badge-gold")
  );
  root.append(topStrip);

  const oppStrip = el("div", null, "uf-opponents");
  st.order.forEach((id) => {
    const cnt = (st.hands[id] || []).length;
    const isCur = id === currentId;
    const chip = el("div", null, "uf-opp" + (isCur ? " active" : "") + (id === my ? " is-me" : ""));
    chip.append(
      el("span", id === my ? `${nameOf(id)} (you)` : nameOf(id), "uf-opp-name"),
      el("span", `${cnt} card${cnt === 1 ? "" : "s"}`, "uf-opp-count")
    );
    oppStrip.append(chip);
  });
  root.append(oppStrip);

  if (room.log) {
    root.append(el("p", room.log, "uf-log"));
  }

  // Center table: current claim + face-down pile
  const tableBox = el("section", null, "surface bf-table-box");
  const sMeta = suitInfo(activeSuit);
  const pileVisual = el("div", null, "bf-pile-visual");
  const backStack = el("div", null, "bf-back-stack");
  backStack.append(el("span", String(st.table.length), "bf-pile-num"));
  const claimCol = el("div", null, "bf-claim-col");
  if (st.opening) {
    claimCol.append(
      el("span", "Opening Play Required", "phase-tag"),
      el("strong", "7 of Spades (♠)", "bf-claim-big"),
      el("span", "Select your 7♠ (and any bluff cards) to open!", "note")
    );
  } else if (st.claim) {
    claimCol.append(
      el("span", "Active Claim on Table", "phase-tag"),
      el("strong", `${st.claim.rank} of ${sMeta.name} (${sMeta.sym})`, "bf-claim-big" + (sMeta.red ? " is-red-txt" : ""))
    );
    if (st.lastDrop) {
      claimCol.append(
        el("span", `Last drop: ${nameOf(st.lastDrop.by)} put down ${st.lastDrop.count} card${st.lastDrop.count === 1 ? "" : "s"}`, "note")
      );
    }
  } else {
    claimCol.append(
      el("span", "Fresh Pile — Open Lead!", "phase-tag"),
      el("strong", `${nameOf(currentId)} picks any rank & suit`, "bf-claim-big"),
      el("span", "Drop 1+ face-down cards with your claim.", "note")
    );
  }
  pileVisual.append(backStack, claimCol);
  tableBox.append(pileVisual);
  root.append(tableBox);

  // Free lead Rank & Suit selector (only for current player when table is empty and not opening)
  if (isMyTurn && needNewLead) {
    const picker = el("section", null, "surface bf-lead-picker");
    picker.append(el("span", "Declare your new claim:", "field-label"));

    const rankRow = el("div", null, "bf-rank-row");
    RANKS.forEach((r) => {
      const b = el("button", r, "chip" + (leadRank === r ? " on" : ""), () => {
        leadRank = r;
        ctx.rerender();
      });
      b.type = "button";
      rankRow.append(b);
    });

    const suitRow = el("div", null, "bf-suit-row");
    SUITS.forEach((s) => {
      const b = el("button", `${s.sym} ${s.name}`, "chip" + (leadSuit === s.code ? " on" : ""), () => {
        leadSuit = s.code;
        ctx.rerender();
      });
      b.type = "button";
      suitRow.append(b);
    });
    picker.append(rankRow, suitRow);
    root.append(picker);
  }

  // Action buttons (Drop / Challenge / Pass)
  const actionRow = el("div", null, "bf-actions");
  if (isMyTurn) {
    const selCount = selectedIds.size;
    const dropLabel =
      selCount > 0
        ? `Drop ${selCount} × ${activeRank}${suitInfo(activeSuit).sym}`
        : `Select cards to drop`;
    const dropBtn = el("button", dropLabel, "btn go", () => {
      if (!selectedIds.size) return;
      const res = applyDrop(room.bf, my, [...selectedIds], activeRank, activeSuit, nameOf);
      if (res) {
        selectedIds = new Set();
        ctx.updateRoom(res);
      }
    });
    dropBtn.type = "button";
    dropBtn.disabled = selCount === 0;
    actionRow.append(dropBtn);
  }

  if (canChallenge) {
    const chalBtn = el("button", `BLUFF! (${nameOf(st.lastDrop.by)} lied?)`, "btn danger-outline", () => {
      const res = applyChallenge(room.bf, my, nameOf);
      if (res) {
        selectedIds = new Set();
        ctx.updateRoom(res);
      }
    });
    chalBtn.type = "button";
    actionRow.append(chalBtn);
  }

  if (isMyTurn && st.lastDrop && !st.opening) {
    const passBtn = el("button", "Pass turn", "btn ghost", () => {
      const res = applyPass(room.bf, my, nameOf);
      if (res) {
        selectedIds = new Set();
        ctx.updateRoom(res);
      }
    });
    passBtn.type = "button";
    actionRow.append(passBtn);
  }

  if (actionRow.children.length) root.append(actionRow);

  // Player's own hand
  const handHead = el("div", null, "section-row");
  handHead.append(
    el("h3", `Your hand (${myHand.length})`, "section-head"),
    el(
      "span",
      isMyTurn
        ? selectedIds.size
          ? `${selectedIds.size} selected`
          : "Tap cards to select"
        : `Waiting for ${nameOf(currentId)}`,
      "section-meta" + (isMyTurn ? " ready" : "")
    )
  );
  root.append(handHead);

  const handGrid = el("div", null, "bf-hand");
  myHand.forEach((card) => {
    const isSel = selectedIds.has(card.i);
    const cardEl = makeCardFace(card, {
      clickable: isMyTurn,
      selected: isSel,
      onClick: () => {
        if (!isMyTurn) return;
        playSfx("card");
        if (selectedIds.has(card.i)) selectedIds.delete(card.i);
        else selectedIds.add(card.i);
        ctx.rerender();
      }
    });
    handGrid.append(cardEl);
  });
  root.append(handGrid);

  container.append(root);
}

export function getTurnInfo(room) {
  const bf = room?.bf;
  if (!bf || room.phase !== "play" || !Array.isArray(bf.order)) return null;
  const uid = bf.order[bf.turn || 0];
  if (!uid) return null;
  return {
    playerId: uid,
    key: `bf:${bf.turn}:${bf.table?.length || 0}:${bf.lastDrop?.by || "n"}`,
    label: "Your Bluff turn!"
  };
}

export async function runBotTurn(ctx, botId) {
  const { room, nameOf } = ctx;
  if (room?.phase !== "play" || !room.bf) return;
  const st = getState(room.bf);
  if (st.order[st.turn] !== botId) return;
  const hand = st.hands[botId] || [];

  // Lead new pile
  if (!st.claim) {
    const starter = st.opening
      ? hand.find((c) => c.r === "7" && c.s === "S") || hand[0]
      : hand[0];
    if (!starter) return;
    const res = applyDrop(st, botId, [starter.i], starter.r, starter.s, nameOf);
    if (res) await ctx.updateRoom(res);
    return;
  }

  // Play honestly if bot holds matching card
  const matches = hand.filter((c) => c.r === st.claim.rank && c.s === st.claim.suit);
  if (matches.length) {
    const res = applyDrop(st, botId, matches.slice(0, 1).map((c) => c.i), st.claim.rank, st.claim.suit, nameOf);
    if (res) {
      await ctx.updateRoom(res);
      if (res.phase === "over" && ctx.postEvent) ctx.postEvent(`${res.winner} won Bluff! 🃏`);
      return;
    }
  }

  // Occasionally challenge big drops, otherwise pass
  if (st.lastDrop && st.lastDrop.by !== botId && Math.random() < (st.lastDrop.count >= 3 ? 0.55 : 0.22)) {
    const res = applyChallenge(st, botId, nameOf);
    if (res) {
      await ctx.updateRoom(res);
      if (ctx.postEvent) ctx.postEvent(`${nameOf(botId)} called BLUFF on ${nameOf(st.lastDrop.by)}!`);
      return;
    }
  }
  const passRes = applyPass(st, botId, nameOf);
  if (passRes) await ctx.updateRoom(passRes);
}

export async function skipTurn(ctx) {
  const { room, nameOf } = ctx;
  if (room?.phase !== "play" || !room.bf) return;
  const st = getState(room.bf);
  const skipped = st.order[st.turn];
  const res = applyPass(st, skipped, nameOf);
  if (res) await ctx.updateRoom({ ...res, log: `${nameOf(skipped)} was skipped.` });
}
