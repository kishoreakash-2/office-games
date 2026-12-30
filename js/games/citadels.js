import { el, shuffle, optionChips } from "../utils.js";
import { playSfx } from "../sound.js";

const CITADELS_ART = "./assets/citadels_card.svg";

export const meta = {
  id: "citadels",
  name: "Citadels Revised",
  tag: "Drafting & City Building",
  shortDesc: "Secretly draft royal roles each round, collect gold, trigger Assassin/Thief/Wizard powers, and build the grandest city first!",
  cover: CITADELS_ART,
  minPlayers: 2,
  maxPlayers: 7,
  supportsBots: true,
  accent: "#A8641D",
  icon: `<path d="M3 20h18M5 20V10l3-2 3 2v10M13 20V6l4-3 4 3v14"/><path d="M8 14h1M16 10h2M16 14h2"/>`,
  rules: [
    "Each round, secretly draft 1 character card (ranks 1–8). Roles are called in rank order from 1 to 8.",
    "On your turn: gather resources (2 Gold OR draw 2 districts & keep 1), use your role's power/income, and build a district.",
    "Choose Classic roles (Assassin, Thief, Magician, King, Bishop, Merchant, Architect, Warlord) or Revised Edition swaps (Tax Collector, Wizard, Patrician, Navigator)!",
    "First player to build 7 (Quick) or 8 (Classic) districts triggers the final round end.",
    "Score district costs + Unique bonuses + All 5 Colors (+3) + First to finish (+4) / Finished (+2). Highest score wins!"
  ],
  defaultOptions: {
    charSet: "revised",
    cityGoal: 7
  }
};

export const SUIT_INFO = {
  n: { id: "n", name: "Noble", color: "#F2C066", deep: "#A8641D" },
  r: { id: "r", name: "Religious", color: "#4C7DAE", deep: "#223E5B" },
  t: { id: "t", name: "Trade", color: "#6DC29F", deep: "#1F6F52" },
  m: { id: "m", name: "Military", color: "#F69176", deep: "#D95944" },
  u: { id: "u", name: "Unique", color: "#9C84C9", deep: "#584285" }
};

export const CHARACTER_SETS = {
  classic: [
    { rank: 1, id: "assassin", name: "Assassin", color: null, desc: "Name a character (2–8) to kill and skip their turn." },
    { rank: 2, id: "thief", name: "Thief", color: null, desc: "Steal all gold from another character (3–8, not killed)." },
    { rank: 3, id: "magician", name: "Magician", color: null, desc: "Swap hands with a player OR redraw chosen cards." },
    { rank: 4, id: "king", name: "King", color: "n", desc: "Take the Crown + gain 1 gold per Noble district." },
    { rank: 5, id: "bishop", name: "Bishop", color: "r", desc: "Safe from Warlord + gain 1 gold per Religious district." },
    { rank: 6, id: "merchant", name: "Merchant", color: "t", desc: "+1 bonus gold + 1 gold per Trade district." },
    { rank: 7, id: "architect", name: "Architect", color: null, desc: "Draw +2 extra cards and build up to 3 districts." },
    { rank: 8, id: "warlord", name: "Warlord", color: "m", desc: "+1 gold per Military district. Pay cost−1 to destroy 1 district." }
  ],
  revised: [
    { rank: 1, id: "assassin", name: "Assassin", color: null, desc: "Name a character (2–8) to kill and skip their turn." },
    { rank: 2, id: "tax_collector", name: "Tax Collector", color: null, desc: "Collect 1 gold each time another player builds this round." },
    { rank: 3, id: "wizard", name: "Wizard", color: null, desc: "Peek at a player's hand and steal 1 card of your choice." },
    { rank: 4, id: "patrician", name: "Patrician", color: "n", desc: "Take the Crown + draw 1 card per Noble district." },
    { rank: 5, id: "bishop", name: "Bishop", color: "r", desc: "Safe from Warlord + gain 1 gold per Religious district." },
    { rank: 6, id: "merchant", name: "Merchant", color: "t", desc: "+1 bonus gold + 1 gold per Trade district." },
    { rank: 7, id: "navigator", name: "Navigator", color: null, desc: "Gain +4 gold OR draw +4 cards (cannot build this turn)." },
    { rank: 8, id: "warlord", name: "Warlord", color: "m", desc: "+1 gold per Military district. Pay cost−1 to destroy 1 district." }
  ]
};

const DISTRICT_TEMPLATES = [
  // Noble (Yellow / Honey)
  { name: "Manor", suit: "n", cost: 3, count: 5 },
  { name: "Castle", suit: "n", cost: 4, count: 4 },
  { name: "Palace", suit: "n", cost: 5, count: 3 },
  // Religious (Blue / Navy)
  { name: "Temple", suit: "r", cost: 1, count: 3 },
  { name: "Church", suit: "r", cost: 2, count: 3 },
  { name: "Monastery", suit: "r", cost: 3, count: 3 },
  { name: "Cathedral", suit: "r", cost: 5, count: 2 },
  // Trade (Green / Mint)
  { name: "Tavern", suit: "t", cost: 1, count: 5 },
  { name: "Market", suit: "t", cost: 2, count: 4 },
  { name: "Trading Post", suit: "t", cost: 2, count: 3 },
  { name: "Docks", suit: "t", cost: 3, count: 3 },
  { name: "Harbor", suit: "t", cost: 4, count: 3 },
  { name: "Town Hall", suit: "t", cost: 5, count: 2 },
  // Military (Red / Coral)
  { name: "Watchtower", suit: "m", cost: 1, count: 3 },
  { name: "Prison", suit: "m", cost: 2, count: 3 },
  { name: "Battlefield", suit: "m", cost: 3, count: 3 },
  { name: "Fortress", suit: "m", cost: 5, count: 2 },
  // Unique (Plum — real working abilities!)
  { name: "Keep", suit: "u", cost: 3, count: 2, effect: "Immune to Warlord" },
  { name: "Haunted Quarter", suit: "u", cost: 2, count: 1, effect: "Wild color at scoring" },
  { name: "School of Magic", suit: "u", cost: 6, count: 1, effect: "Matches role income color" },
  { name: "Imperial Treasury", suit: "u", cost: 5, count: 1, effect: "+1 pt per gold at end" },
  { name: "Map Room", suit: "u", cost: 5, count: 1, effect: "+1 pt per card in hand" },
  { name: "Dragon Gate", suit: "u", cost: 6, pts: 8, count: 1, effect: "Worth 8 pts at end" },
  { name: "University", suit: "u", cost: 6, pts: 8, count: 1, effect: "Worth 8 pts at end" },
  { name: "Statue", suit: "u", cost: 3, count: 1, effect: "+5 pts if you have Crown" },
  { name: "Great Wall", suit: "u", cost: 6, count: 1, effect: "Warlord pays +1 more" },
  { name: "Wishing Well", suit: "u", cost: 5, count: 1, effect: "+1 pt per Unique built" }
];

// Local transient UI state (never pollutes Firebase)
let magicianSelected = new Set();
let wizardTarget = null;
let powerMode = null; // null | "kill" | "rob" | "swap" | "redraw" | "wizard" | "destroy"
let lastUiTurnKey = "";

export function getCharacterList(setId) {
  return CHARACTER_SETS[setId === "classic" ? "classic" : "revised"];
}

export function getCharByRank(setId, rank) {
  return getCharacterList(setId).find((c) => c.rank === Number(rank)) || null;
}

export function buildDistrictDeck() {
  const deck = [];
  let id = 1;
  for (const tpl of DISTRICT_TEMPLATES) {
    for (let i = 0; i < tpl.count; i++) {
      deck.push({
        id: id++,
        name: tpl.name,
        suit: tpl.suit,
        cost: tpl.cost,
        pts: tpl.pts ?? tpl.cost,
        effect: tpl.effect || ""
      });
    }
  }
  return shuffle(deck);
}

function drawCards(state, count) {
  let deck = (state.deck || []).slice();
  let discard = (state.discard || []).slice();
  const pulled = [];
  for (let i = 0; i < count; i++) {
    if (!deck.length && discard.length) {
      deck = shuffle(discard);
      discard = [];
    }
    if (!deck.length) break;
    pulled.push(deck.shift());
  }
  return { pulled, deck, discard };
}

function hasDistrict(city, name) {
  return (city || []).some((d) => d.name === name);
}

export function countSuitIncome(city, charColor) {
  if (!charColor) return 0;
  return (city || []).filter((d) => d.suit === charColor || d.name === "School of Magic").length;
}

export function prepareDraftRound(prevState, roundNum) {
  const n = prevState.order.length;
  const chars = getCharacterList(prevState.charSet);
  let faceUpCount = n >= 6 ? 0 : n === 5 ? 1 : 2;

  let pool = shuffle(chars.map((c) => c.rank));
  let faceDown = pool.shift();
  let faceUp = [];

  if (faceUpCount > 0) {
    // Classic rule: Rank 4 (King/Patrician) is never discarded face-up
    const validFaceUp = [];
    const leftovers = [];
    for (const r of pool) {
      if (validFaceUp.length < faceUpCount && r !== 4) {
        validFaceUp.push(r);
      } else {
        leftovers.push(r);
      }
    }
    faceUp = validFaceUp;
    pool = shuffle(leftovers);
  }

  const crownIdx = Math.max(0, prevState.order.indexOf(prevState.crown));
  const draftOrder = [];
  for (let i = 0; i < n; i++) {
    draftOrder.push(prevState.order[(crownIdx + i) % n]);
  }

  return {
    ...prevState,
    round: roundNum,
    stage: "draft",
    draftOrder,
    draftIdx: 0,
    draftPool: pool,
    faceDown,
    faceUp,
    picks: {},
    callRank: 0,
    turn: draftOrder[0],
    killedRank: null,
    robbedRank: null,
    robberUid: null,
    gathered: false,
    drawOffer: [],
    incomeClaimed: false,
    powerUsed: false,
    buildsLeft: 0,
    wizardPeekUid: null,
    log: `Round ${roundNum} Draft — starting with Crown holder!`
  };
}

export function pickCharacter(state, uid, rank, nameOf = (id) => id) {
  if (state.stage !== "draft" || state.turn !== uid) return state;
  const pool = (state.draftPool || []).slice();
  const isSevenLast = state.order.length === 7 && state.draftIdx === 6;
  const picks = { ...(state.picks || {}) };
  let faceDown = state.faceDown;
  let nextPool = pool;

  if (isSevenLast && rank === faceDown) {
    faceDown = pool[0] ?? null;
    nextPool = [];
  } else {
    if (!pool.includes(rank)) return state;
    nextPool = pool.filter((r) => r !== rank);
  }

  picks[uid] = rank;
  const nextIdx = (state.draftIdx || 0) + 1;

  if (nextIdx >= state.draftOrder.length) {
    return advanceCall(
      {
        ...state,
        picks,
        draftPool: nextPool,
        faceDown,
        draftIdx: nextIdx,
        stage: "call",
        callRank: 0,
        log: "All roles drafted! Calling ranks 1 → 8…"
      },
      nameOf
    );
  }

  const nextUid = state.draftOrder[nextIdx];
  return {
    ...state,
    picks,
    draftPool: nextPool,
    faceDown,
    draftIdx: nextIdx,
    turn: nextUid,
    log: `${nameOf(uid)} picked a secret role. ${nameOf(nextUid)} drafts next.`
  };
}

export function advanceCall(state, nameOf = (id) => id) {
  const picks = state.picks || {};
  const rankToUid = {};
  for (const [uid, r] of Object.entries(picks)) rankToUid[Number(r)] = uid;

  let r = (state.callRank || 0) + 1;
  const notes = [];
  const players = structuredClone(state.players || {});
  let crown = state.crown;

  while (r <= 8) {
    const owner = rankToUid[r];
    if (!owner) {
      r++;
      continue;
    }
    const ch = getCharByRank(state.charSet, r);
    if (state.killedRank === r) {
      notes.push(`${ch.name} (${nameOf(owner)}) was assassinated!`);
      r++;
      continue;
    }

    // Apply start-of-turn automatic triggers
    if (state.robbedRank === r && state.robberUid && state.robberUid !== owner) {
      const stolen = players[owner].gold || 0;
      players[owner].gold = 0;
      players[state.robberUid].gold = (players[state.robberUid].gold || 0) + stolen;
      notes.push(`Thief stole ${stolen} gold from ${nameOf(owner)}!`);
    }

    if (ch.id === "king" || ch.id === "patrician") {
      crown = owner;
      notes.push(`${nameOf(owner)} takes the Crown!`);
    }

    let deck = (state.deck || []).slice();
    let discard = (state.discard || []).slice();
    let buildsLeft = 1;

    if (ch.id === "merchant") {
      players[owner].gold = (players[owner].gold || 0) + 1;
      notes.push(`${nameOf(owner)} got +1 Merchant bonus gold!`);
    } else if (ch.id === "architect") {
      const pulledRes = drawCards({ deck, discard }, 2);
      deck = pulledRes.deck;
      discard = pulledRes.discard;
      players[owner].hand = [...(players[owner].hand || []), ...pulledRes.pulled];
      buildsLeft = 3;
      notes.push(`${nameOf(owner)} (Architect) drew +2 cards & may build 3!`);
    } else if (ch.id === "navigator") {
      buildsLeft = 0;
    }

    return {
      ...state,
      players,
      deck,
      discard,
      crown,
      stage: "call",
      callRank: r,
      turn: owner,
      gathered: false,
      drawOffer: [],
      incomeClaimed: false,
      powerUsed: false,
      buildsLeft,
      wizardPeekUid: null,
      log: notes.length ? notes.join(" ") : `${ch.rank}. ${ch.name} — ${nameOf(owner)}'s turn!`
    };
  }

  // Round complete — check if someone reached cityGoal
  if (state.firstFinisher) {
    return finishGame({ ...state, players, crown }, nameOf);
  }
  return prepareDraftRound({ ...state, players, crown }, (state.round || 1) + 1);
}

export function gatherGold(state, uid, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.gathered) return state;
  const players = structuredClone(state.players);
  players[uid].gold = (players[uid].gold || 0) + 2;
  return {
    ...state,
    players,
    gathered: true,
    log: `${nameOf(uid)} took 2 gold.`
  };
}

export function startGatherDraw(state, uid, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.gathered) return state;
  if ((state.drawOffer || []).length) return state;
  const { pulled, deck, discard } = drawCards(state, 2);
  if (pulled.length === 1) {
    const players = structuredClone(state.players);
    players[uid].hand = [...(players[uid].hand || []), pulled[0]];
    return {
      ...state,
      players,
      deck,
      discard,
      gathered: true,
      drawOffer: [],
      log: `${nameOf(uid)} drew 1 district card.`
    };
  }
  if (!pulled.length) {
    return gatherGold(state, uid, nameOf);
  }
  return {
    ...state,
    deck,
    discard,
    drawOffer: pulled,
    log: `${nameOf(uid)} is choosing 1 of 2 drawn cards…`
  };
}

export function keepDrawnCard(state, uid, cardId, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || !(state.drawOffer || []).length) return state;
  const kept = state.drawOffer.find((c) => c.id === cardId) || state.drawOffer[0];
  const tossed = state.drawOffer.filter((c) => c.id !== kept.id);
  const players = structuredClone(state.players);
  players[uid].hand = [...(players[uid].hand || []), kept];
  return {
    ...state,
    players,
    discard: [...(state.discard || []), ...tossed],
    drawOffer: [],
    gathered: true,
    log: `${nameOf(uid)} drew and kept 1 district card.`
  };
}

export function claimIncome(state, uid, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.incomeClaimed) return state;
  const ch = getCharByRank(state.charSet, state.callRank);
  if (!ch || !ch.color) return state;
  const players = structuredClone(state.players);
  const cnt = countSuitIncome(players[uid].city, ch.color);

  if (ch.id === "patrician") {
    const { pulled, deck, discard } = drawCards(state, cnt);
    players[uid].hand = [...(players[uid].hand || []), ...pulled];
    return {
      ...state,
      players,
      deck,
      discard,
      incomeClaimed: true,
      log: `${nameOf(uid)} (Patrician) drew ${pulled.length} card${pulled.length === 1 ? "" : "s"} from Noble districts.`
    };
  }

  players[uid].gold = (players[uid].gold || 0) + cnt;
  return {
    ...state,
    players,
    incomeClaimed: true,
    log: `${nameOf(uid)} (${ch.name}) collected +${cnt} gold from ${SUIT_INFO[ch.color].name} districts.`
  };
}

export function buildDistrict(state, uid, cardId, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || (state.buildsLeft || 0) <= 0) return state;
  const players = structuredClone(state.players);
  const p = players[uid];
  const cardIdx = (p.hand || []).findIndex((c) => c.id === cardId);
  if (cardIdx < 0) return state;
  const card = p.hand[cardIdx];
  if (card.cost > (p.gold || 0)) return state;
  if (hasDistrict(p.city, card.name)) return state;

  p.gold -= card.cost;
  p.hand = p.hand.filter((c) => c.id !== cardId);
  p.city = [...(p.city || []), card];

  const notes = [`${nameOf(uid)} built ${card.name} (${card.cost}g).`];

  // Revised Edition: Tax Collector automatically collects 1g whenever another player builds
  if (state.charSet === "revised") {
    const taxOwner = Object.entries(state.picks || {}).find(([, r]) => Number(r) === 2)?.[0];
    if (taxOwner && taxOwner !== uid && state.killedRank !== 2 && p.gold > 0) {
      p.gold -= 1;
      players[taxOwner].gold = (players[taxOwner].gold || 0) + 1;
      notes.push(`Paid 1g tax to ${nameOf(taxOwner)}!`);
    }
  }

  let firstFinisher = state.firstFinisher || null;
  if (!firstFinisher && p.city.length >= (state.cityGoal || 7)) {
    firstFinisher = uid;
    notes.push(`${nameOf(uid)} finished their city! Final round!`);
  }

  return {
    ...state,
    players,
    buildsLeft: (state.buildsLeft || 1) - 1,
    firstFinisher,
    log: notes.join(" ")
  };
}

export function getEligibleDestroyTargets(state, warlordUid) {
  const res = [];
  const wGold = state.players?.[warlordUid]?.gold || 0;
  const bishopUid = Object.entries(state.picks || {}).find(([, r]) => Number(r) === 5)?.[0];
  const bishopAlive = bishopUid && state.killedRank !== 5;

  for (const oppId of state.order) {
    if (oppId === warlordUid) continue;
    const opp = state.players[oppId];
    const city = opp.city || [];
    if (city.length >= (state.cityGoal || 7)) continue; // Finished city is safe
    if (bishopAlive && oppId === bishopUid) continue; // Bishop is safe
    const hasWall = hasDistrict(city, "Great Wall");
    for (const d of city) {
      if (d.name === "Keep") continue; // Keep is indestructible
      const cost = Math.max(0, d.cost - 1 + (hasWall && d.name !== "Great Wall" ? 1 : 0));
      if (cost <= wGold) {
        res.push({ targetUid: oppId, card: d, cost });
      }
    }
  }
  return res;
}

export function destroyDistrict(state, warlordUid, targetUid, cardId, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== warlordUid || state.powerUsed) return state;
  const targets = getEligibleDestroyTargets(state, warlordUid);
  const match = targets.find((t) => t.targetUid === targetUid && t.card.id === cardId);
  if (!match) return state;
  const players = structuredClone(state.players);
  players[warlordUid].gold -= match.cost;
  players[targetUid].city = players[targetUid].city.filter((d) => d.id !== cardId);
  return {
    ...state,
    players,
    discard: [...(state.discard || []), match.card],
    powerUsed: true,
    log: `${nameOf(warlordUid)} (Warlord) paid ${match.cost}g and destroyed ${nameOf(targetUid)}'s ${match.card.name}!`
  };
}

export function useAssassin(state, uid, targetRank, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.powerUsed) return state;
  const r = Number(targetRank);
  if (r < 2 || r > 8) return state;
  const ch = getCharByRank(state.charSet, r);
  return {
    ...state,
    killedRank: r,
    powerUsed: true,
    log: `${nameOf(uid)} (Assassin) targeted the ${ch.name}!`
  };
}

export function useThief(state, uid, targetRank, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.powerUsed) return state;
  const r = Number(targetRank);
  if (r < 3 || r > 8 || r === state.killedRank) return state;
  const ch = getCharByRank(state.charSet, r);
  return {
    ...state,
    robbedRank: r,
    robberUid: uid,
    powerUsed: true,
    log: `${nameOf(uid)} (Thief) will rob the ${ch.name}!`
  };
}

export function useMagicianSwap(state, uid, targetUid, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.powerUsed || targetUid === uid) return state;
  const players = structuredClone(state.players);
  if (!players[targetUid]) return state;
  const tmp = players[uid].hand || [];
  players[uid].hand = players[targetUid].hand || [];
  players[targetUid].hand = tmp;
  return {
    ...state,
    players,
    powerUsed: true,
    log: `${nameOf(uid)} (Magician) swapped hands with ${nameOf(targetUid)}!`
  };
}

export function useMagicianRedraw(state, uid, cardIds, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.powerUsed) return state;
  const dropSet = new Set(cardIds || []);
  if (!dropSet.size) return state;
  const players = structuredClone(state.players);
  const kept = [];
  const tossed = [];
  for (const c of players[uid].hand || []) {
    if (dropSet.has(c.id)) tossed.push(c);
    else kept.push(c);
  }
  if (!tossed.length) return state;
  const { pulled, deck, discard } = drawCards(
    { deck: state.deck, discard: [...(state.discard || []), ...tossed] },
    tossed.length
  );
  players[uid].hand = [...kept, ...pulled];
  return {
    ...state,
    players,
    deck,
    discard,
    powerUsed: true,
    log: `${nameOf(uid)} (Magician) traded ${tossed.length} card${tossed.length === 1 ? "" : "s"} for new ones.`
  };
}

export function useWizardSteal(state, uid, targetUid, cardId, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.powerUsed || targetUid === uid) return state;
  const players = structuredClone(state.players);
  const oppHand = players[targetUid]?.hand || [];
  const card = oppHand.find((c) => c.id === cardId);
  if (!card) return state;
  players[targetUid].hand = oppHand.filter((c) => c.id !== cardId);
  players[uid].hand = [...(players[uid].hand || []), card];
  return {
    ...state,
    players,
    powerUsed: true,
    wizardPeekUid: null,
    log: `${nameOf(uid)} (Wizard) took a district card from ${nameOf(targetUid)}'s hand!`
  };
}

export function useNavigatorPower(state, uid, choice, nameOf = (id) => id) {
  if (state.stage !== "call" || state.turn !== uid || state.powerUsed) return state;
  const players = structuredClone(state.players);
  if (choice === "gold") {
    players[uid].gold = (players[uid].gold || 0) + 4;
    return {
      ...state,
      players,
      powerUsed: true,
      log: `${nameOf(uid)} (Navigator) took +4 gold!`
    };
  }
  const { pulled, deck, discard } = drawCards(state, 4);
  players[uid].hand = [...(players[uid].hand || []), ...pulled];
  return {
    ...state,
    players,
    deck,
    discard,
    powerUsed: true,
    log: `${nameOf(uid)} (Navigator) drew +${pulled.length} cards!`
  };
}

export function scorePlayer(p, { isFirst, hasCrown, cityGoal = 7 }) {
  const city = p.city || [];
  const districtPts = city.reduce((sum, d) => sum + (d.pts ?? d.cost), 0);

  // All 5 colors bonus (Haunted Quarter fills 1 missing color)
  const suits = new Set(city.map((d) => d.suit));
  const hasHaunted = hasDistrict(city, "Haunted Quarter");
  const effectiveSuits = suits.size + (hasHaunted && !suits.has("x") && suits.size === 4 ? 1 : 0);
  const colorsBonus = effectiveSuits >= 5 ? 3 : 0;

  const finishBonus = isFirst ? 4 : city.length >= cityGoal ? 2 : 0;

  let uniqueBonus = 0;
  if (hasDistrict(city, "Imperial Treasury")) uniqueBonus += p.gold || 0;
  if (hasDistrict(city, "Map Room")) uniqueBonus += (p.hand || []).length;
  if (hasDistrict(city, "Statue") && hasCrown) uniqueBonus += 5;
  if (hasDistrict(city, "Wishing Well")) uniqueBonus += city.filter((d) => d.suit === "u").length;

  return {
    districtPts,
    colorsBonus,
    finishBonus,
    uniqueBonus,
    total: districtPts + colorsBonus + finishBonus + uniqueBonus
  };
}

export function finishGame(state, nameOf = (id) => id) {
  const scores = {};
  for (const uid of state.order) {
    scores[uid] = scorePlayer(state.players[uid], {
      isFirst: state.firstFinisher === uid,
      hasCrown: state.crown === uid,
      cityGoal: state.cityGoal || 7
    });
  }
  const ranked = state.order.slice().sort((a, b) => {
    const d = scores[b].total - scores[a].total;
    if (d !== 0) return d;
    const g = (state.players[b].gold || 0) - (state.players[a].gold || 0);
    if (g !== 0) return g;
    return (state.players[b].hand || []).length - (state.players[a].hand || []).length;
  });
  return {
    ...state,
    stage: "over",
    scores,
    ranked,
    winner: ranked[0],
    log: `${nameOf(ranked[0])} wins Citadels with ${scores[ranked[0]].total} points! 👑`
  };
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Character Set",
      [
        { value: "revised", label: "Revised Edition" },
        { value: "classic", label: "Classic (1–8)" }
      ],
      opts.charSet || "revised",
      (val) => onChange({ charSet: val })
    ),
    optionChips(
      "City Size Goal",
      [
        { value: 7, label: "7 Districts (Quick)" },
        { value: 8, label: "8 Districts (Classic)" }
      ],
      opts.cityGoal ?? 7,
      (val) => onChange({ cityGoal: Number(val) })
    )
  );
  return wrap;
}

export async function start(ctx) {
  const opts = { ...meta.defaultOptions, ...(ctx.room.options || {}) };
  const order = ctx.playerIds.slice(0, 7);
  let deck = buildDistrictDeck();
  const players = {};
  for (const id of order) {
    players[id] = {
      gold: 2,
      hand: deck.splice(0, 4),
      city: []
    };
  }
  const crown = order[Math.floor(Math.random() * order.length)];
  const base = {
    matchId: (ctx.room.citadels?.matchId || 0) + 1,
    charSet: opts.charSet === "classic" ? "classic" : "revised",
    cityGoal: Number(opts.cityGoal) === 8 ? 8 : 7,
    order,
    crown,
    players,
    deck,
    discard: [],
    firstFinisher: null,
    round: 1
  };
  const initial = prepareDraftRound(base, 1);
  await ctx.updateRoom({ phase: "play", citadels: initial });
}

export async function playAgain(ctx) {
  await ctx.updateRoom({ phase: "lobby", citadels: null });
}

export function cleanup() {
  magicianSelected.clear();
  wizardTarget = null;
  powerMode = null;
  lastUiTurnKey = "";
}

function districtCardEl(d, opts = {}) {
  const suit = SUIT_INFO[d.suit] || SUIT_INFO.n;
  const tag = opts.clickable ? "button" : "div";
  const node = el(tag, null, "ct-card" + (opts.selected ? " on" : "") + (opts.disabled ? " disabled" : ""));
  if (tag === "button") {
    node.type = "button";
    node.disabled = Boolean(opts.disabled);
    if (opts.onClick) node.addEventListener("click", opts.onClick);
  }
  node.style.setProperty("--suit-col", suit.color);
  node.style.setProperty("--suit-deep", suit.deep);

  const head = el("div", null, "ct-card-head");
  head.append(el("span", String(d.cost), "ct-cost"), el("span", suit.name, "ct-suit-pill"));
  node.append(head, el("strong", d.name, "ct-card-name"));
  if (d.effect) node.append(el("span", d.effect, "ct-card-eff"));
  if (opts.hint) node.append(el("span", opts.hint, "ct-card-hint"));
  return node;
}

export function render(container, ctx) {
  const st = ctx.room.citadels;
  if (!st) {
    container.append(el("p", "Waiting for host to start Citadels…", "note center"));
    return;
  }

  const turnKey = `${st.matchId}-${st.round}-${st.stage}-${st.callRank}-${st.turn}`;
  if (turnKey !== lastUiTurnKey) {
    lastUiTurnKey = turnKey;
    magicianSelected.clear();
    wizardTarget = null;
    powerMode = null;
  }

  const save = (next) => ctx.setPath("citadels", next);
  const chars = getCharacterList(st.charSet);
  const myChar = st.picks?.[ctx.my] ? getCharByRank(st.charSet, st.picks[ctx.my]) : null;
  const isMyTurn = st.stage !== "over" && st.turn === ctx.my;
  const me = st.players?.[ctx.my] || { gold: 0, hand: [], city: [] };

  const wrap = el("div", null, "ct-game");

  // Top round & rank call strip
  const headBar = el("div", null, "ct-topbar");
  headBar.append(
    el("span", `Round ${st.round} · Goal ${st.cityGoal} districts`, "ct-meta-pill"),
    el("span", st.charSet === "revised" ? "Revised Set" : "Classic Set", "ct-meta-pill soft")
  );
  wrap.append(headBar);

  if (st.stage !== "over") {
    const rankStrip = el("div", null, "ct-rank-strip");
    chars.forEach((c) => {
      const isUp = (st.faceUp || []).includes(c.rank);
      const isKilled = st.killedRank === c.rank;
      const isCur = st.stage === "call" && st.callRank === c.rank;
      const isMine = myChar && myChar.rank === c.rank;
      const cls =
        "ct-rank-pill" +
        (isCur ? " active" : "") +
        (isUp ? " faceup" : "") +
        (isKilled ? " killed" : "") +
        (isMine ? " mine" : "");
      const pill = el("span", `${c.rank} ${c.name.slice(0, 6)}${isKilled ? " ✕" : ""}`, cls);
      pill.title = `${c.rank}. ${c.name}${isUp ? " (Discarded face-up)" : ""}`;
      rankStrip.append(pill);
    });
    wrap.append(rankStrip);
  }

  if (st.log) wrap.append(el("p", st.log, "ct-log"));

  // Game Over Podium
  if (st.stage === "over") {
    const winCard = el("section", null, "surface ct-win-card");
    winCard.append(
      el("span", "Final Standings", "phase-tag"),
      el("h2", `${ctx.nameOf(st.winner)} wins with ${st.scores[st.winner].total} pts! 👑`, "ct-win-title")
    );
    const list = el("div", null, "ct-score-list");
    (st.ranked || []).forEach((uid, i) => {
      const sc = st.scores[uid];
      const row = el("div", null, "ct-score-row" + (i === 0 ? " lead" : ""));
      const left = el("div", null, "ct-sc-left");
      left.append(
        el("strong", `#${i + 1} ${ctx.nameOf(uid)}`),
        el("span", `Districts ${sc.districtPts} · Colors +${sc.colorsBonus} · Finish +${sc.finishBonus} · Unique +${sc.uniqueBonus}`, "ct-sc-sub")
      );
      row.append(left, el("strong", `${sc.total} pts`, "ct-sc-total"));
      list.append(row);
    });
    winCard.append(list);
    if (ctx.isHost) {
      const again = el("button", "Play Again", "btn go", () => playAgain(ctx));
      again.type = "button";
      winCard.append(again);
    } else {
      winCard.append(el("p", `Waiting for ${ctx.nameOf(ctx.room.host)} to start another game…`, "note center"));
    }
    wrap.append(winCard);
  }

  // Players overview grid (Crown, Gold, Hand count, Built City)
  const pGrid = el("div", null, "ct-players-grid");
  st.order.forEach((uid) => {
    const p = st.players?.[uid] || { gold: 0, hand: [], city: [] };
    const isTurn = st.stage !== "over" && st.turn === uid;
    const card = el("div", null, "ct-player-card" + (isTurn ? " active" : "") + (uid === ctx.my ? " is-me" : ""));
    const top = el("div", null, "ct-pc-top");
    top.append(
      el("strong", `${st.crown === uid ? "👑 " : ""}${ctx.nameOf(uid)}${uid === ctx.my ? " (You)" : ""}`, "ct-pc-name"),
      el("span", `💰${p.gold || 0}  🃏${(p.hand || []).length}`, "ct-pc-res")
    );
    card.append(top);
    const cityRow = el("div", null, "ct-city-row");
    const city = p.city || [];
    if (!city.length) {
      cityRow.append(el("span", "No districts yet", "ct-city-empty"));
    } else {
      city.forEach((d) => {
        const s = SUIT_INFO[d.suit] || SUIT_INFO.n;
        const chip = el("span", `${d.name} (${d.cost})`, "ct-city-chip");
        chip.style.setProperty("--suit-col", s.color);
        chip.style.setProperty("--suit-deep", s.deep);
        if (d.effect) chip.title = d.effect;
        cityRow.append(chip);
      });
    }
    card.append(cityRow);
    pGrid.append(card);
  });
  wrap.append(pGrid);

  // DRAFT STAGE
  if (st.stage === "draft") {
    const draftBox = el("section", null, "surface ct-draft-box");
    const upNames = (st.faceUp || []).map((r) => {
      const c = getCharByRank(st.charSet, r);
      return `${c.rank}. ${c.name}`;
    });
    draftBox.append(
      el("span", "Secret Draft", "setup-kicker"),
      el(
        "h3",
        isMyTurn ? "Choose your secret character" : `Waiting for ${ctx.nameOf(st.turn)} to draft…`,
        "panel-title"
      )
    );
    if (upNames.length) {
      draftBox.append(el("p", `Discarded face-up: ${upNames.join(", ")}`, "note"));
    }
    if (isMyTurn) {
      const isSevenLast = st.order.length === 7 && st.draftIdx === 6;
      const options = isSevenLast
        ? [...(st.draftPool || []), st.faceDown].filter((r) => r != null)
        : st.draftPool || [];
      const grid = el("div", null, "ct-role-grid");
      options.sort((a, b) => a - b).forEach((rank) => {
        const ch = getCharByRank(st.charSet, rank);
        const btn = el("button", null, "ct-role-btn", () => save(pickCharacter(st, ctx.my, rank, ctx.nameOf)));
        btn.type = "button";
        if (ch.color) btn.style.setProperty("--suit-col", SUIT_INFO[ch.color].color);
        btn.append(
          el("span", `${ch.rank}`, "ct-role-rank"),
          el("strong", ch.name, "ct-role-name"),
          el("span", ch.desc, "ct-role-desc")
        );
        grid.append(btn);
      });
      draftBox.append(grid);
    } else if (myChar) {
      draftBox.append(el("p", `Your secret role: ${myChar.rank}. ${myChar.name} — ${myChar.desc}`, "callout callout-gold"));
    }
    wrap.append(draftBox);
  }

  // CALL / ACTION STAGE (Your Turn!)
  if (st.stage === "call" && isMyTurn && myChar) {
    const actBox = el("section", null, "surface ct-action-box");
    actBox.append(
      el("span", `Your Turn · ${myChar.rank}. ${myChar.name}`, "setup-kicker"),
      el("p", myChar.desc, "note")
    );

    // Step 1: Gather resources (or pick 1 of 2 drawn cards)
    if (!st.gathered) {
      if ((st.drawOffer || []).length) {
        actBox.append(el("strong", "Pick 1 district card to keep:", "ct-step-title"));
        const offerRow = el("div", null, "ct-hand-grid");
        st.drawOffer.forEach((d) => {
          offerRow.append(
            districtCardEl(d, {
              clickable: true,
              hint: "Tap to keep",
              onClick: () => save(keepDrawnCard(st, ctx.my, d.id, ctx.nameOf))
            })
          );
        });
        actBox.append(offerRow);
      } else {
        const gRow = el("div", null, "ct-btn-row");
        const gBtn = el("button", "Take 2 Gold", "btn go", () => save(gatherGold(st, ctx.my, ctx.nameOf)));
        gBtn.type = "button";
        const dBtn = el("button", "Draw 2 (Keep 1)", "btn ghost", () => save(startGatherDraw(st, ctx.my, ctx.nameOf)));
        dBtn.type = "button";
        gRow.append(gBtn, dBtn);
        actBox.append(gRow);
      }
    }

    // Step 2: Role Income & Special Power
    if (st.gathered) {
      const pRow = el("div", null, "ct-btn-row");

      if (myChar.color && !st.incomeClaimed) {
        const cnt = countSuitIncome(me.city, myChar.color);
        const label =
          myChar.id === "patrician"
            ? `Draw +${cnt} Noble cards`
            : `Collect +${cnt} ${SUIT_INFO[myChar.color].name} Gold`;
        const incBtn = el("button", label, "btn ghost", () => save(claimIncome(st, ctx.my, ctx.nameOf)));
        incBtn.type = "button";
        pRow.append(incBtn);
      }

      if (!st.powerUsed) {
        if (myChar.id === "assassin") {
          const btn = el("button", "Assassinate Role", "btn ghost", () => {
            powerMode = powerMode === "kill" ? null : "kill";
            ctx.rerender();
          });
          btn.type = "button";
          pRow.append(btn);
        } else if (myChar.id === "thief") {
          const btn = el("button", "Rob Role", "btn ghost", () => {
            powerMode = powerMode === "rob" ? null : "rob";
            ctx.rerender();
          });
          btn.type = "button";
          pRow.append(btn);
        } else if (myChar.id === "magician") {
          const sBtn = el("button", "Swap Hand", "btn ghost", () => {
            powerMode = powerMode === "swap" ? null : "swap";
            ctx.rerender();
          });
          sBtn.type = "button";
          const rBtn = el("button", "Redraw Cards", "btn ghost", () => {
            powerMode = powerMode === "redraw" ? null : "redraw";
            magicianSelected.clear();
            ctx.rerender();
          });
          rBtn.type = "button";
          pRow.append(sBtn, rBtn);
        } else if (myChar.id === "wizard") {
          const btn = el("button", "Peek & Steal Card", "btn ghost", () => {
            powerMode = powerMode === "wizard" ? null : "wizard";
            wizardTarget = null;
            ctx.rerender();
          });
          btn.type = "button";
          pRow.append(btn);
        } else if (myChar.id === "navigator") {
          const g4 = el("button", "Navigator: +4 Gold", "btn ghost", () => save(useNavigatorPower(st, ctx.my, "gold", ctx.nameOf)));
          g4.type = "button";
          const c4 = el("button", "Navigator: +4 Cards", "btn ghost", () => save(useNavigatorPower(st, ctx.my, "cards", ctx.nameOf)));
          c4.type = "button";
          pRow.append(g4, c4);
        } else if (myChar.id === "warlord") {
          const eligible = getEligibleDestroyTargets(st, ctx.my);
          const btn = el("button", `Destroy District (${eligible.length})`, "btn danger-outline", () => {
            powerMode = powerMode === "destroy" ? null : "destroy";
            ctx.rerender();
          });
          btn.type = "button";
          btn.disabled = eligible.length === 0;
          pRow.append(btn);
        }
      }

      if (pRow.childNodes.length) actBox.append(pRow);

      // Power sub-pickers
      if (!st.powerUsed && powerMode === "kill") {
        const sub = el("div", null, "ct-subpicker");
        sub.append(el("span", "Choose character to assassinate:", "opt-label"));
        const chips = el("div", null, "chip-group");
        chars.filter((c) => c.rank >= 2).forEach((c) => {
          const b = el("button", `${c.rank}. ${c.name}`, "chip", () => save(useAssassin(st, ctx.my, c.rank, ctx.nameOf)));
          b.type = "button";
          chips.append(b);
        });
        sub.append(chips);
        actBox.append(sub);
      }

      if (!st.powerUsed && powerMode === "rob") {
        const sub = el("div", null, "ct-subpicker");
        sub.append(el("span", "Choose character to rob:", "opt-label"));
        const chips = el("div", null, "chip-group");
        chars.filter((c) => c.rank >= 3 && c.rank !== st.killedRank).forEach((c) => {
          const b = el("button", `${c.rank}. ${c.name}`, "chip", () => save(useThief(st, ctx.my, c.rank, ctx.nameOf)));
          b.type = "button";
          chips.append(b);
        });
        sub.append(chips);
        actBox.append(sub);
      }

      if (!st.powerUsed && powerMode === "swap") {
        const sub = el("div", null, "ct-subpicker");
        sub.append(el("span", "Swap entire hand with:", "opt-label"));
        const chips = el("div", null, "chip-group");
        st.order.filter((id) => id !== ctx.my).forEach((id) => {
          const b = el("button", `${ctx.nameOf(id)} (${(st.players[id].hand || []).length})`, "chip", () => save(useMagicianSwap(st, ctx.my, id, ctx.nameOf)));
          b.type = "button";
          chips.append(b);
        });
        sub.append(chips);
        actBox.append(sub);
      }

      if (!st.powerUsed && powerMode === "redraw") {
        const sub = el("div", null, "ct-subpicker");
        sub.append(el("span", "Tap cards to discard & redraw:", "opt-label"));
        const grid = el("div", null, "ct-hand-grid");
        (me.hand || []).forEach((d) => {
          grid.append(
            districtCardEl(d, {
              clickable: true,
              selected: magicianSelected.has(d.id),
              hint: magicianSelected.has(d.id) ? "Selected" : "Tap to trade",
              onClick: () => {
                if (magicianSelected.has(d.id)) magicianSelected.delete(d.id);
                else magicianSelected.add(d.id);
                ctx.rerender();
              }
            })
          );
        });
        const goRedraw = el("button", `Trade ${magicianSelected.size} Selected`, "btn go", () => {
          save(useMagicianRedraw(st, ctx.my, [...magicianSelected], ctx.nameOf));
        });
        goRedraw.type = "button";
        goRedraw.disabled = magicianSelected.size === 0;
        sub.append(grid, goRedraw);
        actBox.append(sub);
      }

      if (!st.powerUsed && powerMode === "wizard") {
        const sub = el("div", null, "ct-subpicker");
        if (!wizardTarget) {
          sub.append(el("span", "Inspect hand of:", "opt-label"));
          const chips = el("div", null, "chip-group");
          st.order.filter((id) => id !== ctx.my && (st.players[id].hand || []).length > 0).forEach((id) => {
            const b = el("button", `${ctx.nameOf(id)} (${(st.players[id].hand || []).length})`, "chip", () => {
              wizardTarget = id;
              ctx.rerender();
            });
            b.type = "button";
            chips.append(b);
          });
          sub.append(chips);
        } else {
          sub.append(el("span", `Pick 1 card to take from ${ctx.nameOf(wizardTarget)}:`, "opt-label"));
          const grid = el("div", null, "ct-hand-grid");
          (st.players[wizardTarget].hand || []).forEach((d) => {
            grid.append(
              districtCardEl(d, {
                clickable: true,
                hint: "Steal card",
                onClick: () => save(useWizardSteal(st, ctx.my, wizardTarget, d.id, ctx.nameOf))
              })
            );
          });
          sub.append(grid);
        }
        actBox.append(sub);
      }

      if (!st.powerUsed && powerMode === "destroy") {
        const sub = el("div", null, "ct-subpicker");
        sub.append(el("span", "Destroy a district (pay cost − 1):", "opt-label"));
        const eligible = getEligibleDestroyTargets(st, ctx.my);
        const chips = el("div", null, "chip-group");
        eligible.forEach(({ targetUid, card, cost }) => {
          const b = el(
            "button",
            `${ctx.nameOf(targetUid)}: ${card.name} (${cost}g)`,
            "chip",
            () => save(destroyDistrict(st, ctx.my, targetUid, card.id, ctx.nameOf))
          );
          b.type = "button";
          chips.append(b);
        });
        sub.append(chips);
        actBox.append(sub);
      }

      // End Turn CTA
      const endBtn = el("button", "End Turn", "btn go ct-end-btn", () => save(advanceCall(st, ctx.nameOf)));
      endBtn.type = "button";
      actBox.append(endBtn);
    }

    wrap.append(actBox);
  }

  // Your Hand (always visible so you can plan your city!)
  if (st.stage !== "over") {
    const handCard = el("section", null, "surface ct-hand-box");
    const canBuildNow = st.stage === "call" && isMyTurn && st.gathered && (st.buildsLeft || 0) > 0;
    const hHead = el("div", null, "section-row");
    hHead.append(
      el("h3", `Your Hand (${(me.hand || []).length})`, "panel-title"),
      el(
        "span",
        canBuildNow
          ? `${st.buildsLeft} build${st.buildsLeft === 1 ? "" : "s"} left · ${me.gold}g`
          : myChar
            ? `Role: ${myChar.rank}. ${myChar.name}`
            : `${me.gold}g`,
        "section-meta"
      )
    );
    handCard.append(hHead);

    const grid = el("div", null, "ct-hand-grid");
    (me.hand || []).forEach((d) => {
      const dup = hasDistrict(me.city, d.name);
      const afford = d.cost <= (me.gold || 0);
      const buildable = canBuildNow && !dup && afford;
      const hint = canBuildNow
        ? dup
          ? "Already built"
          : !afford
            ? `Need ${d.cost - me.gold}g`
            : "Tap to build"
        : "";
      grid.append(
        districtCardEl(d, {
          clickable: buildable,
          disabled: canBuildNow && !buildable,
          hint,
          onClick: () => save(buildDistrict(st, ctx.my, d.id, ctx.nameOf))
        })
      );
    });
    if (!(me.hand || []).length) {
      grid.append(el("p", "Your hand is empty.", "note"));
    }
    handCard.append(grid);
    wrap.append(handCard);
  }

  container.append(wrap);
}

export function getTurnInfo(room) {
  const st = room?.citadels;
  if (!st || st.stage === "over" || !st.turn) return null;
  return {
    playerId: st.turn,
    key: `ct:${st.round || 1}:${st.stage}:${st.draftIdx || 0}:${st.callRank || 0}:${st.turn}:${st.gathered ? 1 : 0}`,
    label: st.stage === "draft" ? "Draft your role!" : "Your Citadels turn!"
  };
}

export async function runBotTurn(ctx, botId) {
  const st = ctx.room?.citadels;
  if (!st || st.stage === "over" || st.turn !== botId) return;

  if (st.stage === "draft") {
    const avail = (st.draftPool || []).slice();
    if (!avail.length) return;
    const rank = avail[Math.floor(Math.random() * avail.length)];
    await ctx.setPath("citadels", pickCharacter(st, botId, rank, ctx.nameOf));
    return;
  }

  if (st.stage === "call") {
    let next = st;
    if (!next.gathered) {
      next = gatherGold(next, botId, ctx.nameOf);
    }
    if (!next.incomeClaimed) {
      next = claimIncome(next, botId, ctx.nameOf);
    }
    // Build highest-cost affordable non-duplicate district if available
    const me = next.players[botId];
    if (me && (next.buildsLeft || 0) > 0) {
      const candidates = (me.hand || [])
        .filter((d) => !hasDistrict(me.city, d.name) && d.cost <= (me.gold || 0))
        .sort((a, b) => b.cost - a.cost);
      if (candidates.length) {
        next = buildDistrict(next, botId, candidates[0].id, ctx.nameOf);
      }
    }
    next = advanceCall(next, ctx.nameOf);
    await ctx.setPath("citadels", next);
    if (next.stage === "over" && next.winner && ctx.postEvent) {
      ctx.postEvent(`${ctx.nameOf(next.winner)} won Citadels! 🏰`);
      if (ctx.recordWin) ctx.recordWin([next.winner], { [next.winner]: 30 });
    }
  }
}

export async function skipTurn(ctx) {
  const st = ctx.room?.citadels;
  if (!st || st.stage === "over") return;
  if (st.stage === "draft" && (st.draftPool || []).length) {
    await ctx.setPath("citadels", pickCharacter(st, st.turn, st.draftPool[0], ctx.nameOf));
  } else if (st.stage === "call") {
    await ctx.setPath("citadels", advanceCall(st, ctx.nameOf));
  }
}
