import { storageGet, storageSet } from "./utils.js";

const STATS_KEY = "fgStatsV1";
const RECENT_KEY = "fgRecentRoomsV1";

export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getDailySeed(salt = "daily", day = todayKey()) {
  const str = `${salt}:${day}`;
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

export function seededRandom(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle(arr, rng) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function defaultStats() {
  return {
    gamesPlayed: 0,
    wins: 0,
    streak: 0,
    bestStreak: 0,
    dailyStreak: 0,
    lastDaily: "",
    byGame: {}, // { [gameId]: { played: 0, wins: 0, best: 0 } }
    dailyDone: {} // { "vouching:2026-12-30": true }
  };
}

export function getStats() {
  try {
    const raw = storageGet(STATS_KEY, "");
    if (!raw) return defaultStats();
    const parsed = JSON.parse(raw);
    return { ...defaultStats(), ...parsed, byGame: parsed?.byGame || {}, dailyDone: parsed?.dailyDone || {} };
  } catch {
    return defaultStats();
  }
}

function saveStats(st) {
  storageSet(STATS_KEY, JSON.stringify(st));
}

export function recordGamePlay(gameId) {
  const st = getStats();
  st.gamesPlayed += 1;
  const g = st.byGame[gameId] || { played: 0, wins: 0, best: 0 };
  g.played += 1;
  st.byGame[gameId] = g;
  saveStats(st);
}

export function recordGameResult(gameId, { won = false, score = null } = {}) {
  const st = getStats();
  const g = st.byGame[gameId] || { played: 0, wins: 0, best: 0 };
  if (won) {
    st.wins += 1;
    st.streak += 1;
    if (st.streak > st.bestStreak) st.bestStreak = st.streak;
    g.wins += 1;
  } else if (score === null) {
    st.streak = 0;
  }
  if (typeof score === "number" && score > (g.best || 0)) {
    g.best = Math.floor(score);
  }
  st.byGame[gameId] = g;
  saveStats(st);
}

export function recordDailyComplete(gameId, day = todayKey()) {
  const st = getStats();
  const tag = `${gameId}:${day}`;
  if (!st.dailyDone[tag]) {
    st.dailyDone[tag] = true;
    if (st.lastDaily !== day) {
      const prev = new Date(day + "T00:00:00");
      prev.setDate(prev.getDate() - 1);
      const yKey = todayKey(prev);
      st.dailyStreak = st.lastDaily === yKey ? (st.dailyStreak || 0) + 1 : 1;
      st.lastDaily = day;
    }
    saveStats(st);
  }
}

export function isDailyComplete(gameId, day = todayKey()) {
  const st = getStats();
  return Boolean(st.dailyDone[`${gameId}:${day}`]);
}

export const BADGE_DEFS = [
  { id: "first_room", title: "Party Host", desc: "Join or create a room", icon: "🎉", check: (_st, extras) => extras.rooms >= 1 },
  { id: "squad_reg", title: "Squad Regular", desc: "Join 5+ rooms", icon: "👑", check: (_st, extras) => extras.rooms >= 5 },
  { id: "stealth", title: "Stealth Coder", desc: "Score 10+ in Snake", icon: "🐍", check: (_st, extras) => extras.snakeBest >= 10 },
  { id: "manager_pro", title: "Corner Office", desc: "Score 25+ in Snake", icon: "💼", check: (_st, extras) => extras.snakeBest >= 25 },
  { id: "audit_ace", title: "Audit Ace", desc: "Score 500+ in Vouching", icon: "🧾", check: (_st, extras) => extras.vouchBest >= 500 },
  { id: "wordle_win", title: "Word Wizard", desc: "Solve Office Wordle", icon: "🔤", check: (st) => (st.byGame.wordle?.wins || 0) >= 1 },
  { id: "memory_win", title: "Sharp Mind", desc: "Clear Memory Match", icon: "🧠", check: (st) => (st.byGame.memory?.wins || 0) >= 1 },
  { id: "bluff_win", title: "Bluff Buster", desc: "Win a Bluff match", icon: "🃏", check: (st) => (st.byGame.bluff?.wins || 0) >= 1 },
  { id: "ludo_win", title: "Ludo Champ", desc: "Win a Ludo race", icon: "🎲", check: (st) => (st.byGame.ludo?.wins || 0) >= 1 },
  { id: "uno_win", title: "UNO Flipper", desc: "Win a UNO Flip round", icon: "🔄", check: (st) => (st.byGame.unoflip?.wins || 0) >= 1 },
  { id: "citadels_win", title: "Crown Builder", desc: "Win Citadels", icon: "🏰", check: (st) => (st.byGame.citadels?.wins || 0) >= 1 },
  { id: "daily_streak", title: "Daily Grinder", desc: "Complete a Daily Challenge", icon: "🔥", check: (st) => (st.dailyStreak || 0) >= 1 },
  { id: "streak_3", title: "On Fire", desc: "3-game win streak", icon: "⚡", check: (st) => (st.bestStreak || 0) >= 3 }
];

export function getUnlockedBadges() {
  const st = getStats();
  const extras = {
    rooms: Number(storageGet("fgRoomsJoined", "0")) || 0,
    snakeBest: Math.max(
      Number(storageGet("fgManagerBest", "0")) || 0,
      Number(storageGet("fgManagerBest_chill", "0")) || 0,
      Number(storageGet("fgManagerBest_normal", "0")) || 0,
      Number(storageGet("fgManagerBest_micro", "0")) || 0
    ),
    vouchBest: Number(storageGet("fgVouchingBest", "0")) || 0
  };
  return BADGE_DEFS.map((b) => ({
    ...b,
    unlocked: Boolean(b.check(st, extras))
  }));
}

export function getRecentRooms() {
  try {
    const raw = storageGet(RECENT_KEY, "[]");
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function addRecentRoom({ code, gameName, gameId }) {
  if (!code) return;
  const list = getRecentRooms().filter((r) => r.code !== code);
  list.unshift({ code, gameName: gameName || "Game", gameId: gameId || "", ts: Date.now() });
  storageSet(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
}
