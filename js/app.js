import { isConfigured, initError, roomRef, set, get, update, onValue, remove } from "./firebase.js";
import { GAMES, MULTIPLAYER_GAMES, getGame, getDefaultOptions, DEFAULT_GAME_ID } from "./registry.js";
import {
  AVATAR_TONES,
  BURST_EMOJIS,
  initChat,
  initBurstLayer,
  sendBurst,
  postSystemEvent,
  attachRoomChat,
  syncChatMeta,
  detachRoomChat,
  mountEmbeddedChat,
  unmountEmbeddedChat,
  setChatFabAllowed,
  setUnreadListener,
  getMyAvatarToneIndex,
  setMyAvatarToneIndex
} from "./chat.js";
import { playSfx, isSoundEnabled, setSoundEnabled, isHapticsEnabled, setHapticsEnabled } from "./sound.js";
import {
  getStats,
  getUnlockedBadges,
  getRecentRooms,
  addRecentRoom,
  recordGamePlay,
  recordGameResult
} from "./stats.js";
import { createQrSvg } from "./qr.js";
import { isBotId, makeBotId, pickBotName } from "./bots.js";
import {
  $,
  el,
  svgIcon,
  makeRoomCode,
  storageGet,
  storageSet,
  getPlayerId,
  copyText,
  sanitizeFirebaseObj,
  leaderboard
} from "./utils.js";

const my = getPlayerId();
const BASE_TITLE = "Friends Games — Office Breaks & Party Rooms";

// Icons for search bar & floating bottom pill nav
const ICO_SEARCH = `<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>`;
const ICO_CLOSE = `<path d="M18 6 6 18M6 6l12 12"/>`;
const ICO_BACK = `<path d="M19 12H5"/><path d="m11 18-6-6 6-6"/>`;
const ICO_GAMES = `<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>`;
const ICO_CHAT = `<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.34-4-.95L3 21l1.45-5.1A8.5 8.5 0 1 1 21 12Z"/>`;
const ICO_ROOM = `<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>`;
const ICO_PROFILE = `<circle cx="12" cy="8" r="4"/><path d="M4 20c1.8-4 14.2-4 16 0"/>`;
const ICO_CHEVRON = `<path d="m9 6 6 6-6 6"/>`;
const ICO_SUN = `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-2.93 1.41-1.41m11.32-11.32 1.41-1.41M2 12h2m16 0h2m-2.93 7.07-1.41-1.41M6.34 6.34 4.93 4.93"/>`;
const ICO_MOON = `<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>`;
const ICO_QR = `<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v3M14 20h6M18 18h2"/>`;
const ICO_SOUND = `<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a9.5 9.5 0 0 1 0 14"/>`;
const ICO_MUTE = `<path d="M11 5 6 9H2v6h4l5 4V5Z"/><path d="m22 9-6 6m0-6 6 6"/>`;
const ICO_DOWNLOAD = `<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5M12 15V3"/>`;

let themeMode = storageGet("fgTheme", "light") === "dark" ? "dark" : "light";
let deferredInstallPrompt = null;

function applyTheme(mode) {
  themeMode = mode === "dark" ? "dark" : "light";
  document.documentElement.dataset.theme = themeMode;
  storageSet("fgTheme", themeMode);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", themeMode === "dark" ? "#121E2B" : "#FCF8F3");
}

const GAME_CATS = {
  mafia: ["multi", "party"],
  rajarani: ["multi", "party"],
  npat: ["multi", "party"],
  charades: ["multi", "party"],
  drawguess: ["multi", "party"],
  spywords: ["multi", "party"],
  unoflip: ["multi", "cards", "bots"],
  bluff: ["multi", "cards", "bots"],
  ludo: ["multi", "party", "bots"],
  citadels: ["multi", "cards", "bots"],
  roadrash: ["multi", "solo", "party", "bots"],
  cricket: ["multi", "party", "bots"],
  manager: ["solo"],
  vouching: ["solo"],
  wordle: ["solo"],
  memory: ["solo"]
};

const FILTER_CHIPS = [
  { id: "all", label: "All" },
  { id: "multi", label: "Multiplayer" },
  { id: "solo", label: "Solo" },
  { id: "bots", label: "vs Bots" },
  { id: "cards", label: "Cards" },
  { id: "party", label: "Party" }
];

let code = null;
let room = null;
let unsub = null;
let msg = "";
let msgType = "err";

// Primary bottom-nav view state ("games" | "chat" | "room" | "profile")
let navTab = "games";
let searchQuery = "";
let activeFilter = "all";

// Room creation/join state
let roomSubTab = "create"; // "create" | "join"
let selectedGameId = DEFAULT_GAME_ID;
let soloGameId = null;
let draftName = storageGet("fgName", "");
let draftJoinCode = "";
let draftOptions = {}; // { [gameId]: { ...opts } }
let activeGameModule = null;
let copyFeedback = "";
let copyTimer = null;
let busy = null; // "create" | "join" | "bots" | null
let rulesOpen = false;
let chatUnread = 0;
let qrOpen = false;

// Turn timer, title flash & bot loop
let lastTurnKey = "";
let titleFlashTimer = null;
let titleFlashState = false;
let botTimer = null;
let botTurnKey = "";
let turnClockInterval = null;
let turnStartedAt = Date.now();
let turnTrackingKey = "";

GAMES.forEach((g) => {
  draftOptions[g.meta.id] = getDefaultOptions(g.meta.id);
});

// Persistent bottom pill nav refs
let navRootEl = null;
let navButtons = {};
let navChatBadge = null;

function bumpRoomsStat() {
  const cur = Number(storageGet("fgRoomsJoined", "0")) || 0;
  storageSet("fgRoomsJoined", String(cur + 1));
}

function getBestScore(key) {
  const n = Number(storageGet(key, "0"));
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

function clearTitleFlash() {
  if (titleFlashTimer) {
    clearInterval(titleFlashTimer);
    titleFlashTimer = null;
  }
  titleFlashState = false;
  if (document.title !== BASE_TITLE) document.title = BASE_TITLE;
}

function startTitleFlash(label = "Your turn!") {
  clearTitleFlash();
  if (!document.hidden) return;
  titleFlashState = true;
  document.title = `${label} — Friends Games`;
  titleFlashTimer = setInterval(() => {
    titleFlashState = !titleFlashState;
    document.title = titleFlashState ? `${label} — Friends Games` : BASE_TITLE;
  }, 1100);
}

function stopBotTimer() {
  if (botTimer) {
    clearTimeout(botTimer);
    botTimer = null;
  }
}

function stopTurnClock() {
  if (turnClockInterval) {
    clearInterval(turnClockInterval);
    turnClockInterval = null;
  }
}

function checkHashInvite() {
  const raw = (location.hash || "").replace(/^#/, "").trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(raw)) {
    draftJoinCode = raw;
    roomSubTab = "join";
    navTab = "room";
  }
}

function setMsg(text, type = "err") {
  msg = text || "";
  msgType = type;
  render();
}

function flashCopy(label) {
  copyFeedback = label;
  playSfx("click");
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyFeedback = "";
    render();
  }, 1800);
  render();
}

function cleanupActiveGame() {
  stopBotTimer();
  if (activeGameModule && typeof activeGameModule.cleanup === "function") {
    activeGameModule.cleanup();
  }
  activeGameModule = null;
}

function ensureLoungeChatIfIdle() {
  if (!isConfigured || initError) return;
  if (!code) {
    attachRoomChat({
      code: "LOUNGE",
      my,
      getName: () => draftName || "Player",
      count: 0,
      note: "",
      lounge: true
    });
  }
}

let navHistory = [];
let backFabEl = null;

function initBackFab() {
  if (backFabEl) return;
  backFabEl = el("button", null, "back-fab");
  backFabEl.id = "back-fab";
  backFabEl.type = "button";
  backFabEl.hidden = true;
  backFabEl.setAttribute("aria-label", "Go back");
  backFabEl.append(svgIcon(ICO_BACK, "back-fab-ico"), el("span", "Back", "back-fab-label"));
  backFabEl.addEventListener("click", handleGlobalBack);
  document.body.append(backFabEl);
}

function handleGlobalBack() {
  playSfx("click");
  if (qrOpen) {
    qrOpen = false;
    render();
    return;
  }
  if (soloGameId) {
    soloGameId = null;
    cleanupActiveGame();
    const appEl = $("app");
    if (appEl) appEl.classList.remove("wide");
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (navTab === "games" && (searchQuery.trim() || activeFilter !== "all")) {
    searchQuery = "";
    activeFilter = "all";
    render();
    return;
  }
  const prev = navHistory.pop();
  navTab = prev && prev !== navTab ? prev : "games";
  msg = "";
  render();
  window.scrollTo(0, 0);
}

function updateBackFab({ show, mode = "with-nav" }) {
  if (!backFabEl) return;
  backFabEl.hidden = !show;
  backFabEl.classList.toggle("is-with-nav", show && mode === "with-nav");
  backFabEl.classList.toggle("is-beside-chat", show && mode === "beside-chat");
  backFabEl.classList.toggle("is-corner", show && mode === "corner");
}

function switchNavTab(tab) {
  playSfx("click");
  if (tab !== navTab) {
    navHistory.push(navTab);
    if (navHistory.length > 10) navHistory.shift();
  }
  navTab = tab;
  msg = "";
  render();
  window.scrollTo(0, 0);
}

function openGameInRoom(gameId) {
  playSfx("click");
  selectedGameId = gameId;
  roomSubTab = "create";
  msg = "";
  const g = getGame(gameId);
  if (g.meta.solo) {
    soloGameId = gameId;
    render();
    window.scrollTo(0, 0);
    return;
  }
  if (navTab !== "room") {
    navHistory.push(navTab);
    if (navHistory.length > 10) navHistory.shift();
  }
  navTab = "room";
  render();
  window.scrollTo(0, 0);
}

async function leaveRoom() {
  const leavingCode = code;
  const leavingRoom = room;
  if (unsub) {
    unsub();
    unsub = null;
  }
  cleanupActiveGame();
  stopTurnClock();
  clearTitleFlash();
  detachRoomChat();
  qrOpen = false;
  code = null;
  room = null;
  msg = "";
  lastTurnKey = "";
  botTurnKey = "";
  turnTrackingKey = "";
  navTab = "games";
  ensureLoungeChatIfIdle();
  if (location.hash) {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      location.hash = "";
    }
  }
  render();

  if (leavingCode && leavingRoom) {
    try {
      if (leavingRoom.spectators?.[my]) {
        await remove(roomRef(leavingCode, `spectators/${my}`));
        return;
      }
      if (leavingRoom.phase === "lobby") {
        const players = leavingRoom.players || {};
        const humanOthers = Object.keys(players)
          .filter((id) => id !== my && !isBotId(id))
          .sort((a, b) => (players[a]?.joinedAt || 0) - (players[b]?.joinedAt || 0));
        if (humanOthers.length === 0) {
          await remove(roomRef(leavingCode));
        } else {
          const up = { [`players/${my}`]: null };
          if (leavingRoom.host === my) up.host = humanOthers[0];
          await update(roomRef(leavingCode), up);
        }
      }
    } catch {
      // Ignore cleanup failures when offline
    }
  }
}

function enterRoom(c) {
  code = c.toUpperCase();
  msg = "";
  qrOpen = false;
  navTab = "room";
  lastTurnKey = "";
  botTurnKey = "";
  turnTrackingKey = "";
  if (unsub) unsub();
  try {
    history.replaceState(null, "", "#" + code);
  } catch {
    location.hash = code;
  }
  attachRoomChat({
    code,
    my,
    getName: () => room?.players?.[my]?.name || room?.spectators?.[my]?.name || draftName || "Player",
    count: Object.keys(room?.players || {}).length + Object.keys(room?.spectators || {}).length,
    note: "",
    lounge: false
  });
  unsub = onValue(
    roomRef(code),
    (snap) => {
      room = snap.val();
      if (!room) {
        cleanupActiveGame();
        stopTurnClock();
        clearTitleFlash();
        detachRoomChat();
        msg = "This room no longer exists.";
        msgType = "err";
        code = null;
        navTab = "room";
        if (unsub) {
          unsub();
          unsub = null;
        }
        render();
        return;
      }
      const game = getGame(room.game || DEFAULT_GAME_ID);
      addRecentRoom({ code, gameId: game.meta.id, gameName: game.meta.name });
      checkTurnEffects(game);
      render();
      scheduleBotTurn(game);
    },
    (err) => {
      msg = err?.message || "Connection lost. Please check your network.";
      msgType = "err";
      render();
    }
  );
  render();
}

function checkTurnEffects(game) {
  if (!room || room.phase === "lobby" || !room.players?.[my]) {
    lastTurnKey = "";
    turnTrackingKey = "";
    clearTitleFlash();
    return;
  }
  if (typeof game.getTurnInfo !== "function") {
    lastTurnKey = "";
    turnTrackingKey = "";
    return;
  }
  const info = game.getTurnInfo(room);
  if (!info || !info.playerId) {
    lastTurnKey = "";
    return;
  }
  const key = `${room.game}:${room.phase}:${info.key || info.playerId}`;
  if (key !== turnTrackingKey) {
    turnTrackingKey = key;
    turnStartedAt = Date.now();
  }
  if (info.playerId === my && key !== lastTurnKey) {
    playSfx("turn");
    startTitleFlash(info.label ? `${info.label}` : "Your turn!");
  } else if (info.playerId !== my) {
    clearTitleFlash();
  }
  lastTurnKey = key;
}

function scheduleBotTurn(game) {
  stopBotTimer();
  if (!room || room.host !== my || room.phase === "lobby") return;
  if (typeof game.getTurnInfo !== "function" || typeof game.runBotTurn !== "function") return;
  const info = game.getTurnInfo(room);
  if (!info || !info.playerId || !isBotId(info.playerId)) {
    botTurnKey = "";
    return;
  }
  const key = `${room.game}:${room.phase}:${info.key || info.playerId}`;
  botTurnKey = key;
  const ctx = makeCtx();
  botTimer = setTimeout(() => {
    if (!room || room.host !== my || room.phase === "lobby") return;
    if (botTurnKey !== key) return;
    const latestInfo = game.getTurnInfo(room);
    if (!latestInfo || latestInfo.playerId !== info.playerId) return;
    try {
      game.runBotTurn(makeCtx(), info.playerId);
    } catch {
      // avoid stalling
    }
  }, 820);
}

async function createRoom({ withBots = false } = {}) {
  if (busy) return;
  const name = draftName.trim() || (withBots ? "Player" : "");
  if (!name) {
    msg = "Enter your name first.";
    msgType = "err";
    navTab = "room";
    roomSubTab = "create";
    render();
    const nameInput = document.getElementById("player-name");
    if (nameInput) nameInput.focus();
    return;
  }
  storageSet("fgName", name);
  draftName = name;

  const game = getGame(selectedGameId);
  const options = { ...getDefaultOptions(selectedGameId), ...(draftOptions[selectedGameId] || {}) };
  busy = withBots ? "bots" : "create";
  msg = "";
  render();

  try {
    let c = makeRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await get(roomRef(c));
      if (!existing.exists()) break;
      c = makeRoomCode();
    }

    const players = {
      [my]: { name, alive: true, joinedAt: Date.now() }
    };
    if (withBots && game.meta.supportsBots) {
      const customTarget = Number(options.racers || 0);
      const fallbackTarget = game.meta.id === "cricket" ? 5 : game.meta.id === "citadels" ? 4 : 3;
      const targetCount = Math.min(
        game.meta.maxPlayers,
        Math.max(game.meta.minPlayers, customTarget > 0 ? customTarget : fallbackTarget)
      );
      const existingIds = [my];
      const existingNames = [name];
      while (existingIds.length < targetCount) {
        const bId = makeBotId(existingIds);
        const bName = pickBotName(existingNames);
        existingIds.push(bId);
        existingNames.push(bName);
        players[bId] = { name: bName, alive: true, isBot: true, joinedAt: Date.now() + existingIds.length };
      }
    }

    const payload = sanitizeFirebaseObj({
      host: my,
      game: game.meta.id,
      options,
      turnTimer: Number(draftOptions[selectedGameId]?.turnTimer || 0),
      phase: "lobby",
      createdAt: Date.now(),
      players,
      tournament: {}
    });
    await set(roomRef(c), payload);
    bumpRoomsStat();
    addRecentRoom({ code: c, gameId: game.meta.id, gameName: game.meta.name });
    busy = null;
    enterRoom(c);
    postSystemEvent(c, `${name} created a ${game.meta.name} room.`);
    if (withBots && game.meta.supportsBots) {
      setTimeout(() => {
        if (code === c && room && room.phase === "lobby") {
          game.start(makeCtx());
        }
      }, 260);
    }
  } catch (err) {
    busy = null;
    msg = "Could not create room: " + (err?.message || "check connection.");
    msgType = "err";
    render();
  }
}

async function joinRoom(overrideCode = null) {
  if (busy) return;
  const name = draftName.trim();
  const c = String(overrideCode ?? draftJoinCode).trim().toUpperCase();
  if (!name || c.length !== 4) {
    draftJoinCode = c;
    msg = "Enter your name and a 4-letter room code.";
    msgType = "err";
    navTab = "room";
    roomSubTab = "join";
    render();
    return;
  }
  storageSet("fgName", name);
  busy = "join";
  msg = "";
  render();

  try {
    const snap = await get(roomRef(c));
    if (!snap.exists()) {
      busy = null;
      msg = "No room found with code " + c + ".";
      msgType = "err";
      render();
      return;
    }
    const r = snap.val();
    const game = getGame(r.game || DEFAULT_GAME_ID);
    const players = r.players || {};
    const alreadyIn = Boolean(players[my]);

    if (r.phase !== "lobby" && !alreadyIn) {
      // Join as Spectator so late friends can watch live & chat!
      await update(roomRef(c, `spectators/${my}`), { name, joinedAt: Date.now() });
      addRecentRoom({ code: c, gameId: game.meta.id, gameName: game.meta.name });
      busy = null;
      enterRoom(c);
      postSystemEvent(c, `${name} joined as a spectator.`);
      return;
    }
    if (Object.keys(players).length >= game.meta.maxPlayers && !alreadyIn) {
      await update(roomRef(c, `spectators/${my}`), { name, joinedAt: Date.now() });
      addRecentRoom({ code: c, gameId: game.meta.id, gameName: game.meta.name });
      busy = null;
      enterRoom(c);
      postSystemEvent(c, `${name} joined as a spectator (table full).`);
      return;
    }
    if (!alreadyIn) {
      await update(roomRef(c, `players/${my}`), { name, alive: true, joinedAt: Date.now() });
      bumpRoomsStat();
      postSystemEvent(c, `${name} joined the room.`);
    } else if (players[my].name !== name) {
      await update(roomRef(c, `players/${my}`), { name });
    }
    addRecentRoom({ code: c, gameId: game.meta.id, gameName: game.meta.name });
    busy = null;
    enterRoom(c);
  } catch (err) {
    busy = null;
    msg = "Could not join room: " + (err?.message || "check connection.");
    msgType = "err";
    render();
  }
}

function makeCtx() {
  const players = room?.players || {};
  const spectators = room?.spectators || {};
  const playerIds = Object.keys(players).sort((a, b) => (players[a]?.joinedAt || 0) - (players[b]?.joinedAt || 0));
  const spectatorIds = Object.keys(spectators).sort((a, b) => (spectators[a]?.joinedAt || 0) - (spectators[b]?.joinedAt || 0));
  const nameOf = (id) => (players[id] || spectators[id] || {}).name || "?";
  const aliveIds = playerIds.filter((id) => players[id]?.alive !== false);
  const isHost = room?.host === my;
  const isSpectator = !players[my] && Boolean(spectators[my]);

  return {
    code,
    room,
    my,
    isHost,
    isSpectator,
    players,
    spectators,
    playerIds,
    spectatorIds,
    aliveIds,
    nameOf,
    isBot: (id) => isBotId(id) || Boolean(players[id]?.isBot),
    postEvent: (text) => postSystemEvent(code, text),
    recordWin: (winnerIds = [], ptsMap = {}) => {
      const list = Array.isArray(winnerIds) ? winnerIds : [winnerIds].filter(Boolean);
      const gameId = room?.game || DEFAULT_GAME_ID;
      if (!isSpectator) {
        recordGamePlay(gameId);
        recordGameResult(gameId, { won: list.includes(my) });
      }
      if (!isHost) return;
      const curT = { ...(room?.tournament || {}) };
      playerIds.forEach((id) => {
        const entry = curT[id] || { name: nameOf(id), pts: 0, wins: 0 };
        entry.name = nameOf(id);
        entry.pts = (entry.pts || 0) + Number(ptsMap[id] || (list.includes(id) ? 10 : 0));
        if (list.includes(id)) entry.wins = (entry.wins || 0) + 1;
        curT[id] = entry;
      });
      update(roomRef(code), sanitizeFirebaseObj({ tournament: curT })).catch(() => {});
    },
    updateRoom: (up) => update(roomRef(code), sanitizeFirebaseObj(up)),
    setPath: (path, val) => set(roomRef(code, path), sanitizeFirebaseObj(val)),
    setMsg,
    rerender: () => render(),
    msg,
    msgType
  };
}

function renderBrand(showCompact) {
  const header = el("header", null, "site-head" + (showCompact ? " compact" : ""));
  const brandRow = el("div", null, "brand-row");
  const mark = el("span", null, "brand-mark");
  mark.append(svgIcon(`<path d="M4 17L2 8l5 3.5L12 5l5 6.5L22 8l-2 9H4Z"/><path d="M5 20h14"/>`, "brand-mark-ico"));
  const titleWrap = el("div", null, "brand-wrap");
  titleWrap.append(el("h1", "Friends Games", "brand-title"));
  if (!showCompact) {
    titleWrap.append(el("p", "Office breaks, card nights & party rooms.", "brand-sub"));
  }
  brandRow.append(mark, titleWrap);
  header.append(brandRow);
  return header;
}

/* ===== Persistent Floating Bottom Pill Nav ===== */
function initBottomNav(rootEl) {
  navRootEl = rootEl;
  navRootEl.textContent = "";
  const nav = el("nav", null, "bottom-pill-nav");
  nav.setAttribute("aria-label", "Primary navigation");

  const items = [
    { id: "games", label: "Games", icon: ICO_GAMES },
    { id: "chat", label: "Chat", icon: ICO_CHAT },
    { id: "room", label: "Room", icon: ICO_ROOM },
    { id: "profile", label: "Profile", icon: ICO_PROFILE }
  ];

  items.forEach((item) => {
    const btn = el("button", null, "pill-nav-btn");
    btn.type = "button";
    btn.setAttribute("aria-label", item.label);
    const icoWrap = el("span", null, "pill-nav-ico-wrap");
    icoWrap.append(svgIcon(item.icon, "pill-nav-ico"));
    if (item.id === "chat") {
      navChatBadge = el("span", "0", "pill-nav-badge");
      navChatBadge.hidden = true;
      icoWrap.append(navChatBadge);
    }
    btn.append(icoWrap, el("span", item.label, "pill-nav-label"));
    btn.addEventListener("click", () => switchNavTab(item.id));
    navButtons[item.id] = btn;
    nav.append(btn);
  });

  navRootEl.append(nav);
}

function updateBottomNav({ show }) {
  if (!navRootEl) return;
  navRootEl.hidden = !show;
  document.body.classList.toggle("has-pill-nav", show);
  Object.entries(navButtons).forEach(([id, btn]) => {
    const active = id === navTab;
    btn.classList.toggle("on", active);
    btn.setAttribute("aria-current", active ? "page" : "false");
  });
  if (navChatBadge) {
    const showBadge = chatUnread > 0 && navTab !== "chat";
    navChatBadge.hidden = !showBadge;
    if (showBadge) navChatBadge.textContent = chatUnread > 9 ? "9+" : String(chatUnread);
  }
}

/* ===== Tab 1: Games Feed ===== */
function filterGames() {
  const q = searchQuery.trim().toLowerCase();
  const byCat = GAMES.filter((g) => {
    const cats = GAME_CATS[g.meta.id] || [];
    return activeFilter === "all" || cats.includes(activeFilter);
  });
  if (!q) return byCat;

  const titleMatches = byCat.filter((g) => g.meta.name.toLowerCase().includes(q));
  if (titleMatches.length) {
    return titleMatches.sort((a, b) => {
      const as = a.meta.name.toLowerCase().startsWith(q) ? 0 : 1;
      const bs = b.meta.name.toLowerCase().startsWith(q) ? 0 : 1;
      return as - bs;
    });
  }

  return byCat.filter((g) => {
    const m = g.meta;
    const hay = `${m.tag} ${m.shortDesc} ${(m.rules || []).join(" ")}`.toLowerCase();
    return hay.includes(q);
  });
}

function buildGamesFeed(slot) {
  slot.textContent = "";
  const list = filterGames();
  const isFiltering = Boolean(searchQuery.trim()) || activeFilter !== "all";

  if (!list.length) {
    const empty = el("div", null, "surface feed-empty");
    empty.append(
      el("strong", `No games matching "${searchQuery.trim()}"`),
      el("p", "Try searching Wordle, Spy, Draw, Memory, Bluff, UNO, or Ludo.", "note center")
    );
    const resetBtn = el("button", "Show all games", "btn ghost", () => {
      searchQuery = "";
      activeFilter = "all";
      const sInput = document.getElementById("game-search-input");
      if (sInput) sInput.value = "";
      buildGamesFeed(slot);
      syncFilterChips();
    });
    resetBtn.type = "button";
    empty.append(resetBtn);
    slot.append(empty);
    return;
  }

  if (!isFiltering) {
    const featured = getGame(selectedGameId) || GAMES[0];
    const fm = featured.meta;
    const hero = el("article", null, "hero-game-card");
    if (fm.cover) {
      const heroImg = document.createElement("img");
      heroImg.src = fm.cover;
      heroImg.alt = fm.name;
      heroImg.className = "hero-game-img";
      hero.append(heroImg);
    }
    const overlay = el("div", null, "hero-game-overlay");
    const metaRow = el("div", null, "hero-meta-row");
    metaRow.append(
      el("span", "Featured", "hero-pill"),
      el("span", fm.solo ? "Solo · 1 player" : `${fm.minPlayers}–${fm.maxPlayers} players`, "hero-pill soft")
    );
    if (fm.supportsBots) metaRow.append(el("span", "Bots", "hero-pill soft"));
    const info = el("div", null, "hero-game-info");
    info.append(
      el("h2", fm.name, "hero-game-title"),
      el("p", fm.shortDesc, "hero-game-desc")
    );
    const ctaRow = el("div", null, "hero-cta-row");
    const playBtn = el("button", fm.solo ? "Play Now" : "Create Room", "btn go hero-cta", () => openGameInRoom(fm.id));
    playBtn.type = "button";
    const joinQuick = el("button", "Join Code", "btn hero-cta-ghost", () => {
      roomSubTab = "join";
      switchNavTab("room");
    });
    joinQuick.type = "button";
    ctaRow.append(playBtn, joinQuick);
    overlay.append(metaRow, info, ctaRow);
    hero.append(overlay);
    slot.append(hero);
  }

  const featuredId = !isFiltering ? (getGame(selectedGameId) || GAMES[0]).meta.id : null;
  const feedItems = featuredId ? list.filter((g) => g.meta.id !== featuredId) : list;

  const listHead = el("div", null, "section-row");
  listHead.append(
    el("h2", isFiltering ? "Search results" : "More games", "section-head"),
    el("span", `${feedItems.length} ${feedItems.length === 1 ? "game" : "games"}`, "section-meta")
  );
  slot.append(listHead);

  const stack = el("div", null, "feed-stack");
  feedItems.forEach((game) => {
    const m = game.meta;
    const row = el("button", null, "feed-game-card" + (m.id === selectedGameId ? " is-selected" : ""), () => {
      selectedGameId = m.id;
      openGameInRoom(m.id);
    });
    row.type = "button";

    const thumb = el("div", null, "fg-thumb");
    if (m.cover) {
      const img = document.createElement("img");
      img.src = m.cover;
      img.alt = m.name;
      img.className = "fg-thumb-img";
      img.loading = "lazy";
      thumb.append(img);
    } else {
      thumb.append(svgIcon(m.icon, "ico"));
    }

    const body = el("div", null, "fg-body");
    const topLine = el("div", null, "fg-top-line");
    const badgesWrap = el("div", null, "fg-badges");
    badgesWrap.append(
      el("span", m.solo ? "Solo" : `${m.minPlayers}–${m.maxPlayers}p`, "fg-badge" + (m.solo ? " solo" : ""))
    );
    if (m.supportsBots) badgesWrap.append(el("span", "Bots", "fg-badge bots"));
    topLine.append(el("strong", m.name, "fg-title"), badgesWrap);
    body.append(
      topLine,
      el("span", m.tag, "fg-tag"),
      el("span", m.shortDesc, "fg-desc")
    );

    const arrow = el("span", null, "fg-chevron");
    arrow.append(svgIcon(ICO_CHEVRON, "fg-chevron-ico"));

    row.append(thumb, body, arrow);
    stack.append(row);
  });
  slot.append(stack);
}

function syncFilterChips() {
  document.querySelectorAll(".filter-chip").forEach((b) => {
    b.classList.toggle("on", b.dataset.filter === activeFilter);
  });
}

function renderGamesView(app) {
  const searchBar = el("div", null, "search-bar-wrap");
  const searchForm = el("div", null, "search-pill");
  const searchInput = document.createElement("input");
  searchInput.id = "game-search-input";
  searchInput.className = "search-input";
  searchInput.type = "search";
  searchInput.placeholder = "Game Search";
  searchInput.value = searchQuery;
  searchInput.autocomplete = "off";
  searchInput.setAttribute("aria-label", "Search games");

  const clearBtn = el("button", null, "search-clear");
  clearBtn.type = "button";
  clearBtn.hidden = !searchQuery;
  clearBtn.setAttribute("aria-label", "Clear search");
  clearBtn.append(svgIcon(ICO_CLOSE, "search-clear-ico"));

  const iconWrap = el("span", null, "search-ico-wrap");
  iconWrap.append(svgIcon(ICO_SEARCH, "search-ico"));

  const feedSlot = el("div", null, "games-feed-slot");
  feedSlot.id = "games-feed-slot";

  const syncBack = () => {
    updateBackFab({ show: Boolean(searchQuery.trim()) || activeFilter !== "all", mode: "with-nav" });
  };
  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    clearBtn.hidden = !searchQuery;
    buildGamesFeed(feedSlot);
    syncBack();
  });
  clearBtn.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearBtn.hidden = true;
    buildGamesFeed(feedSlot);
    syncBack();
    searchInput.focus();
  });

  searchForm.append(searchInput, clearBtn, iconWrap);
  searchBar.append(searchForm);

  const chipRow = el("div", null, "filter-row");
  FILTER_CHIPS.forEach((fc) => {
    const chip = el("button", fc.label, "filter-chip" + (activeFilter === fc.id ? " on" : ""), () => {
      activeFilter = fc.id;
      syncFilterChips();
      buildGamesFeed(feedSlot);
      syncBack();
    });
    chip.type = "button";
    chip.dataset.filter = fc.id;
    chipRow.append(chip);
  });
  searchBar.append(chipRow);
  app.append(searchBar);

  if (msg) app.append(el("p", msg, msgType === "err" ? "msg-banner err" : "msg-banner"));
  buildGamesFeed(feedSlot);
  app.append(feedSlot);
}

/* ===== Tab 2: Embedded Live Chat ===== */
function renderChatTabView(app) {
  const wrap = el("section", null, "chat-tab-shell");
  if (!code) ensureLoungeChatIfIdle();
  const topHint = el("div", null, "chat-tab-bar");
  const label = code ? `Room ${code}` : "Squad Lounge";
  topHint.append(el("strong", label, "chat-tab-label"));
  const goRoom = el("button", code ? "Back to Lobby" : "Create / Join Room", "tb-btn", () => switchNavTab("room"));
  goRoom.type = "button";
  topHint.append(goRoom);
  wrap.append(topHint);

  const slot = el("div", null, "embedded-chat-slot");
  wrap.append(slot);
  app.append(wrap);
  mountEmbeddedChat(slot);
}

/* ===== Tab 3: Create or Join Room ===== */
function renderRoomSetupView(app) {
  app.append(renderBrand(true));

  const tabs = el("div", null, "mode-tabs");
  const createTab = el("button", "Create a Room", "mode-tab" + (roomSubTab === "create" ? " on" : ""), () => {
    roomSubTab = "create";
    msg = "";
    render();
  });
  createTab.type = "button";
  const joinTab = el("button", "Join with Code", "mode-tab" + (roomSubTab === "join" ? " on" : ""), () => {
    roomSubTab = "join";
    msg = "";
    render();
  });
  joinTab.type = "button";
  tabs.append(createTab, joinTab);
  app.append(tabs);

  const nameCard = el("section", null, "surface name-card");
  const nameLabel = el("label", "Your name", "field-label");
  nameLabel.htmlFor = "player-name";
  const nameInput = document.createElement("input");
  nameInput.id = "player-name";
  nameInput.className = "input";
  nameInput.type = "text";
  nameInput.placeholder = "What should friends call you?";
  nameInput.maxLength = 14;
  nameInput.value = draftName;
  nameInput.autocomplete = "nickname";
  nameInput.addEventListener("input", () => {
    draftName = nameInput.value;
    storageSet("fgName", draftName);
  });
  nameInput.addEventListener("keydown", (e) => {
    if (e.key !== "Enter") return;
    if (roomSubTab === "join") {
      const codeEl = document.getElementById("join-code");
      if (codeEl && draftJoinCode.length < 4) codeEl.focus();
      else joinRoom();
    } else if (getGame(selectedGameId).meta.solo) {
      soloGameId = selectedGameId;
      render();
    } else {
      createRoom();
    }
  });
  nameCard.append(nameLabel, nameInput);
  app.append(nameCard);

  if (msg) app.append(el("p", msg, msgType === "err" ? "msg-banner err" : "msg-banner"));

  if (roomSubTab === "join") {
    const joinCard = el("section", null, "surface join-card");
    joinCard.append(el("h2", "Join a Friend's Room", "panel-title"));
    const codeLabel = el("label", "4-letter room code", "field-label");
    codeLabel.htmlFor = "join-code";
    const codeInput = document.createElement("input");
    codeInput.id = "join-code";
    codeInput.className = "input code-input";
    codeInput.type = "text";
    codeInput.placeholder = "ABCD";
    codeInput.maxLength = 4;
    codeInput.value = draftJoinCode;
    codeInput.autocomplete = "off";
    codeInput.addEventListener("input", () => {
      draftJoinCode = codeInput.value.toUpperCase().replace(/[^A-Z]/g, "");
      codeInput.value = draftJoinCode;
    });
    codeInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") joinRoom();
    });

    const joinBtn = el("button", busy === "join" ? "Joining room…" : "Join Room", "btn go", () => joinRoom());
    joinBtn.type = "button";
    joinBtn.disabled = busy !== null;
    joinCard.append(
      codeLabel,
      codeInput,
      el("p", "Already started? You'll join live as a spectator and can chat right away.", "note"),
      joinBtn
    );
    app.append(joinCard);

    const recents = getRecentRooms();
    if (recents.length) {
      const recCard = el("section", null, "surface recent-rooms-card");
      recCard.append(el("h3", "Recent Rooms", "panel-title"));
      const recList = el("div", null, "recent-list");
      recents.forEach((r) => {
        const row = el("button", null, "recent-row", () => joinRoom(r.code));
        row.type = "button";
        const left = el("div", null, "recent-info");
        left.append(el("strong", r.code, "recent-code"), el("span", r.gameName || "Room", "recent-game"));
        row.append(left, el("span", "Rejoin →", "recent-cta"));
        recList.append(row);
      });
      recCard.append(recList);
      app.append(recCard);
    }
    return;
  }

  // Only show multiplayer games inside Room Creation
  if (getGame(selectedGameId).meta.solo) {
    selectedGameId = DEFAULT_GAME_ID;
  }

  const stripLabel = el("div", null, "section-row");
  stripLabel.append(
    el("h2", "Pick a game", "section-head"),
    el("span", `${MULTIPLAYER_GAMES.length} multiplayer`, "section-meta")
  );
  app.append(stripLabel);

  const chipStrip = el("div", null, "room-game-strip");
  let activeChipEl = null;
  MULTIPLAYER_GAMES.forEach((g) => {
    const m = g.meta;
    const isSel = m.id === selectedGameId;
    const btn = el("button", null, "rg-chip" + (isSel ? " on" : ""), () => {
      selectedGameId = m.id;
      msg = "";
      render();
    });
    btn.type = "button";
    if (m.cover) {
      const thumb = document.createElement("img");
      thumb.src = m.cover;
      thumb.alt = "";
      thumb.className = "rg-chip-img";
      btn.append(thumb);
    }
    btn.append(el("span", m.name, "rg-chip-name"));
    if (isSel) activeChipEl = btn;
    chipStrip.append(btn);
  });
  app.append(chipStrip);
  if (activeChipEl) {
    requestAnimationFrame(() => activeChipEl.scrollIntoView({ inline: "center", block: "nearest" }));
  }

  const activeGame = getGame(selectedGameId);
  const isSolo = Boolean(activeGame.meta.solo);
  const setup = el("section", null, "surface setup-card");

  const setupHead = el("div", null, "setup-head");
  const titleCol = el("div");
  titleCol.append(
    el("span", isSolo ? "Solo settings" : "Room settings", "setup-kicker"),
    el("h3", activeGame.meta.name, "setup-title")
  );
  setupHead.append(
    titleCol,
    el("span", isSolo ? "Solo · 1 player" : `${activeGame.meta.minPlayers}–${activeGame.meta.maxPlayers} players`, "badge badge-soft")
  );
  setup.append(setupHead);

  if (typeof activeGame.renderOptions === "function") {
    const currentOpts = draftOptions[activeGame.meta.id] || getDefaultOptions(activeGame.meta.id);
    setup.append(
      activeGame.renderOptions(currentOpts, (patch) => {
        draftOptions[activeGame.meta.id] = { ...currentOpts, ...patch };
        render();
      })
    );
  }

  if (activeGame.meta.rules?.length) {
    const det = el("details", null, "rules-details");
    det.open = rulesOpen;
    det.addEventListener("toggle", () => {
      rulesOpen = det.open;
    });
    det.append(el("summary", "How to play"));
    const ul = el("ul", null, "rules-list");
    activeGame.meta.rules.forEach((line) => ul.append(el("li", line)));
    det.append(ul);
    setup.append(det);
  }

  const ctaWrap = el("div", null, "setup-cta-stack");
  const createBtn = el(
    "button",
    isSolo
      ? `Play ${activeGame.meta.name}`
      : busy === "create"
        ? "Creating room…"
        : `Create ${activeGame.meta.name} Room`,
    "btn go create-cta",
    () => {
      if (isSolo) {
        soloGameId = activeGame.meta.id;
        msg = "";
        render();
        window.scrollTo(0, 0);
      } else {
        createRoom({ withBots: false });
      }
    }
  );
  createBtn.type = "button";
  createBtn.disabled = !isSolo && busy !== null;
  ctaWrap.append(createBtn);

  if (activeGame.meta.supportsBots) {
    const botBtn = el(
      "button",
      busy === "bots" ? "Starting vs Bots…" : `Quick Play vs AI Bots`,
      "btn ghost",
      () => createRoom({ withBots: true })
    );
    botBtn.type = "button";
    botBtn.disabled = busy !== null;
    ctaWrap.append(botBtn);
  }
  setup.append(ctaWrap);
  app.append(setup);
}

/* ===== Tab 4: Profile with Stats, Streaks, Badges, Sound & PWA Install ===== */
function renderProfileView(app) {
  const toneIdx = getMyAvatarToneIndex();
  const tone = AVATAR_TONES[toneIdx] || AVATAR_TONES[0];
  const displayName = (draftName || "").trim() || "Player";
  const initial = displayName.charAt(0).toUpperCase() || "P";
  const snakeBest = Math.max(
    getBestScore("fgManagerBest"),
    getBestScore("fgManagerBest_chill"),
    getBestScore("fgManagerBest_normal"),
    getBestScore("fgManagerBest_micro")
  );
  const vouchBest = getBestScore("fgVouchingBest");
  const roomsCount = getBestScore("fgRoomsJoined");
  const stats = getStats();
  const badges = getUnlockedBadges();
  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const card = el("section", null, "surface profile-card");
  const head = el("div", null, "profile-head");
  const av = el("span", initial, "profile-avatar");
  av.style.backgroundColor = tone.bg;
  av.style.color = tone.fg;

  const idCol = el("div", null, "profile-id-col");
  idCol.append(
    el("h2", displayName, "profile-name"),
    el("span", `#${String(my).slice(0, 4).toUpperCase()} · ${unlockedCount}/${badges.length} badges`, "profile-handle")
  );
  head.append(av, idCol);
  card.append(head);

  const statsGrid = el("div", null, "profile-stats");
  [
    { val: String(roomsCount), label: "Rooms" },
    { val: String(stats.gamesPlayed || 0), label: "Played" },
    { val: String(stats.wins || 0), label: "Wins" },
    { val: String(snakeBest), label: "Snake" },
    { val: String(vouchBest), label: "Audit" },
    { val: String(stats.bestStreak || 0), label: "Streak" }
  ].forEach((s) => {
    const cell = el("div", null, "pstat-cell");
    cell.append(el("strong", s.val, "pstat-val"), el("span", s.label, "pstat-label"));
    statsGrid.append(cell);
  });
  card.append(statsGrid);

  const nameLabel = el("label", "Display name", "field-label");
  nameLabel.htmlFor = "profile-name-input";
  const nameInput = document.createElement("input");
  nameInput.id = "profile-name-input";
  nameInput.className = "input";
  nameInput.type = "text";
  nameInput.placeholder = "Your squad nickname";
  nameInput.maxLength = 14;
  nameInput.value = draftName;
  nameInput.addEventListener("input", () => {
    draftName = nameInput.value;
    storageSet("fgName", draftName);
    const liveTitle = card.querySelector(".profile-name");
    const nextName = draftName.trim() || "Player";
    if (liveTitle) liveTitle.textContent = nextName;
    av.textContent = nextName.charAt(0).toUpperCase() || "P";
  });
  card.append(nameLabel, nameInput);

  const swLabel = el("span", "Chat avatar color", "field-label profile-sw-label");
  const swRow = el("div", null, "avatar-swatches");
  AVATAR_TONES.forEach((t, i) => {
    const sw = el("button", i === toneIdx ? "✓" : "", "av-swatch" + (i === toneIdx ? " on" : ""), () => {
      setMyAvatarToneIndex(i);
      playSfx("click");
      render();
    });
    sw.type = "button";
    sw.title = t.name;
    sw.setAttribute("aria-label", `Avatar color ${t.name}`);
    sw.style.backgroundColor = t.bg;
    sw.style.color = t.fg;
    swRow.append(sw);
  });
  card.append(swLabel, swRow);
  app.append(card);

  // Preferences: Theme + Sound + Haptics
  const prefsCard = el("section", null, "surface profile-prefs-card");
  prefsCard.append(el("span", "Preferences", "setup-kicker"));

  const themeRow = el("div", null, "pref-row");
  themeRow.append(el("strong", "Theme", "pref-label"));
  const themeToggle = el("div", null, "theme-toggle");
  themeToggle.setAttribute("role", "group");
  themeToggle.setAttribute("aria-label", "Theme mode");
  [
    { id: "light", label: "Light", icon: ICO_SUN },
    { id: "dark", label: "Dark", icon: ICO_MOON }
  ].forEach((opt) => {
    const btn = el("button", null, "theme-opt" + (themeMode === opt.id ? " on" : ""), () => {
      if (themeMode === opt.id) return;
      applyTheme(opt.id);
      playSfx("click");
      render();
    });
    btn.type = "button";
    btn.setAttribute("aria-pressed", themeMode === opt.id ? "true" : "false");
    btn.append(svgIcon(opt.icon, "theme-ico"), el("span", opt.label));
    themeToggle.append(btn);
  });
  themeRow.append(themeToggle);

  const sfxOn = isSoundEnabled();
  const sfxRow = el("div", null, "pref-row");
  sfxRow.append(el("strong", "Sound Effects", "pref-label"));
  const sfxBtn = el("button", null, "theme-opt pref-pill" + (sfxOn ? " on" : ""), () => {
    setSoundEnabled(!sfxOn);
    if (!sfxOn) playSfx("turn");
    render();
  });
  sfxBtn.type = "button";
  sfxBtn.append(svgIcon(sfxOn ? ICO_SOUND : ICO_MUTE, "theme-ico"), el("span", sfxOn ? "On" : "Muted"));
  sfxRow.append(sfxBtn);

  const hapOn = isHapticsEnabled();
  const hapRow = el("div", null, "pref-row");
  hapRow.append(el("strong", "Haptics", "pref-label"));
  const hapBtn = el("button", hapOn ? "On" : "Off", "theme-opt pref-pill" + (hapOn ? " on" : ""), () => {
    setHapticsEnabled(!hapOn);
    render();
  });
  hapBtn.type = "button";
  hapRow.append(hapBtn);

  prefsCard.append(themeRow, sfxRow, hapRow);

  if (deferredInstallPrompt) {
    const instBtn = el("button", null, "btn go install-btn", async () => {
      deferredInstallPrompt.prompt();
      try { await deferredInstallPrompt.userChoice; } catch {}
      deferredInstallPrompt = null;
      render();
    });
    instBtn.type = "button";
    instBtn.append(svgIcon(ICO_DOWNLOAD, "ico"), el("span", "Install Friends Games App"));
    prefsCard.append(instBtn);
  }
  app.append(prefsCard);

  // Badges Shelf
  const badgeCard = el("section", null, "surface badges-card");
  const bHead = el("div", null, "section-row");
  bHead.append(
    el("span", "Badges & Milestones", "setup-kicker"),
    el("span", `${unlockedCount} / ${badges.length} unlocked`, "section-meta")
  );
  badgeCard.append(bHead);
  const bGrid = el("div", null, "badges-grid");
  badges.forEach((b) => {
    const tile = el("div", null, "badge-tile" + (b.unlocked ? " unlocked" : " locked"));
    tile.title = b.desc;
    tile.append(
      el("span", b.icon, "badge-ico"),
      el("strong", b.title, "badge-name"),
      el("span", b.desc, "badge-desc")
    );
    bGrid.append(tile);
  });
  badgeCard.append(bGrid);
  app.append(badgeCard);

  if (code && room) {
    const activeCard = el("section", null, "surface profile-quick");
    activeCard.append(
      el("span", "Active room", "setup-kicker"),
      el("h3", `Room ${code} · ${getGame(room.game || DEFAULT_GAME_ID).meta.name}`, "panel-title")
    );
    const backBtn = el("button", "Return to Room", "btn go", () => switchNavTab("room"));
    backBtn.type = "button";
    activeCard.append(backBtn);
    app.append(activeCard);
  }

  app.append(el("footer", "Friends Games · Real-time rooms & live chat", "site-footer"));
}

/* ===== Room Lobby & Gameplay ===== */
function renderQrModal(inviteUrl, roomCode) {
  const back = el("div", null, "qr-backdrop", () => {
    qrOpen = false;
    render();
  });
  const card = el("div", null, "surface qr-modal", (e) => e.stopPropagation());
  card.append(
    el("span", "Scan to join", "setup-kicker"),
    el("h3", `Room ${roomCode}`, "panel-title")
  );
  const svg = createQrSvg(inviteUrl, { size: 210, fg: "#223E5B", bg: "#FFFFFF", margin: 3 });
  if (svg) {
    const wrap = el("div", null, "qr-frame");
    wrap.append(svg);
    card.append(wrap);
  } else {
    card.append(el("p", inviteUrl, "note center"));
  }
  card.append(el("p", "Point any phone camera at this QR code to open the room instantly.", "note center"));
  const close = el("button", "Done", "btn go", () => {
    qrOpen = false;
    render();
  });
  close.type = "button";
  card.append(close);
  back.append(card);
  return back;
}

function renderTournamentCard(ctx) {
  const t = ctx.room?.tournament || {};
  const ids = Object.keys(t).filter((id) => (t[id]?.pts || 0) > 0 || (t[id]?.wins || 0) > 0);
  if (!ids.length) return null;
  const scores = {};
  const nameOf = (id) => t[id]?.name || ctx.nameOf(id);
  ids.forEach((id) => { scores[id] = t[id]?.pts || 0; });
  const card = el("section", null, "surface tourney-card");
  const head = el("div", null, "section-row");
  head.append(el("span", "Game Night Scoreboard", "setup-kicker"));
  if (ctx.isHost) {
    const resetBtn = el("button", "Reset", "tb-btn", () => {
      if (window.confirm("Reset cumulative game night scores?")) {
        ctx.updateRoom({ tournament: {} });
      }
    });
    resetBtn.type = "button";
    head.append(resetBtn);
  }
  card.append(head, leaderboard(ids, scores, (id) => `${nameOf(id)}${t[id]?.wins ? ` (${t[id].wins}W)` : ""}`, [ctx.my]));
  return card;
}

function renderLobby(container, ctx, game) {
  const { room, isHost, playerIds, spectatorIds, nameOf, my } = ctx;
  const m = game.meta;
  const opts = { ...getDefaultOptions(m.id), ...(room.options || {}) };

  const codeCard = el("section", null, "surface lobby-code-card");
  codeCard.append(
    el("div", `${m.name} · ${m.tag}`, "phase-tag"),
    el("div", ctx.code, "code"),
    el("p", "Share this code, link, or QR code with friends.", "note center")
  );

  const shareRow = el("div", null, "share-row share-row-3");
  const copyCodeBtn = el(
    "button",
    copyFeedback === "code" ? "Copied!" : "Copy code",
    "btn ghost",
    async () => {
      await copyText(ctx.code);
      flashCopy("code");
    }
  );
  copyCodeBtn.type = "button";
  const inviteUrl = `${location.href.split("#")[0]}#${ctx.code}`;
  const copyLinkBtn = el(
    "button",
    copyFeedback === "link" ? "Copied!" : "Copy link",
    "btn ghost",
    async () => {
      await copyText(inviteUrl);
      flashCopy("link");
    }
  );
  copyLinkBtn.type = "button";
  const qrBtn = el("button", null, "btn ghost qr-btn", () => {
    playSfx("click");
    qrOpen = true;
    render();
  });
  qrBtn.type = "button";
  qrBtn.append(svgIcon(ICO_QR, "ico"), el("span", "QR Code"));
  shareRow.append(copyCodeBtn, copyLinkBtn, qrBtn);
  codeCard.append(shareRow);
  container.append(codeCard);

  if (qrOpen) container.append(renderQrModal(inviteUrl, ctx.code));

  const count = playerIds.length;
  const tooMany = count > m.maxPlayers;
  const ready = count >= m.minPlayers && !tooMany;
  const plHead = el("div", null, "section-row");
  plHead.append(
    el("h2", "Players in room", "section-head"),
    el("span", `${count} / ${m.maxPlayers}`, "section-meta" + (ready ? " ready" : ""))
  );
  container.append(plHead);

  const plList = el("div", null, "player-list");
  playerIds.forEach((id) => {
    const bot = ctx.isBot(id);
    const row = el("div", null, "player-row" + (id === my ? " is-me" : ""));
    const left = el("span", nameOf(id), "player-name");
    const tags = el("div", null, "player-tags");
    if (bot) tags.append(el("span", "AI Bot", "badge badge-info"));
    if (id === room.host) tags.append(el("span", "Host", "badge badge-gold"));
    if (id === my) tags.append(el("span", "You", "badge badge-soft"));
    if (isHost && id !== my) {
      const kickBtn = el("button", "✕", "kick-btn", () => {
        ctx.updateRoom({ [`players/${id}`]: null });
      });
      kickBtn.type = "button";
      kickBtn.title = `Remove ${nameOf(id)}`;
      kickBtn.setAttribute("aria-label", `Remove ${nameOf(id)}`);
      tags.append(kickBtn);
    }
    row.append(left, tags);
    plList.append(row);
  });
  container.append(plList);

  if (spectatorIds.length) {
    const spHead = el("div", null, "section-row");
    spHead.append(el("span", "Spectators waiting", "setup-kicker"), el("span", String(spectatorIds.length), "section-meta"));
    container.append(spHead);
    const spList = el("div", null, "player-list");
    spectatorIds.forEach((sid) => {
      const row = el("div", null, "player-row spectator-row");
      row.append(el("span", nameOf(sid), "player-name"));
      const tags = el("div", null, "player-tags");
      tags.append(el("span", "Watching", "badge badge-soft"));
      if (isHost && playerIds.length < m.maxPlayers) {
        const admit = el("button", "Bring in", "tb-btn", () => {
          ctx.updateRoom({
            [`spectators/${sid}`]: null,
            [`players/${sid}`]: { name: nameOf(sid), alive: true, joinedAt: Date.now() }
          });
        });
        admit.type = "button";
        tags.append(admit);
      }
      row.append(tags);
      spList.append(row);
    });
    container.append(spList);
  }

  if (isHost && m.supportsBots && count < m.maxPlayers) {
    const addBotBtn = el("button", "+ Add AI Bot Player", "btn ghost add-bot-btn", () => {
      const bId = makeBotId(playerIds);
      const bName = pickBotName(playerIds.map(nameOf));
      playSfx("click");
      ctx.updateRoom({ [`players/${bId}`]: { name: bName, alive: true, isBot: true, joinedAt: Date.now() } });
      ctx.postEvent(`${bName} joined the table.`);
    });
    addBotBtn.type = "button";
    container.append(addBotBtn);
  }

  if (tooMany) {
    container.append(
      el("p", `Too many players for ${m.name} (max ${m.maxPlayers}). Switch to a larger game or remove a player.`, "msg-banner err")
    );
  } else if (!ready) {
    const need = m.minPlayers - count;
    container.append(el("p", `Waiting for ${need} more player${need === 1 ? "" : "s"} to start ${m.name}.`, "note"));
  }

  const tourneyCard = renderTournamentCard(ctx);
  if (tourneyCard) container.append(tourneyCard);

  if (isHost) {
    const optsCard = el("section", null, "surface lobby-opts-card");
    optsCard.append(el("h3", "Game & Options", "panel-title"));

    const switchRow = el("div", null, "opt-row");
    switchRow.append(el("span", "Switch game", "opt-label"));
    const select = document.createElement("select");
    select.className = "select";
    select.setAttribute("aria-label", "Switch game");
    MULTIPLAYER_GAMES.forEach((g) => {
      const opt = document.createElement("option");
      opt.value = g.meta.id;
      opt.textContent = `${g.meta.name} (${g.meta.minPlayers}–${g.meta.maxPlayers})${g.meta.supportsBots ? " · Bots" : ""}`;
      if (g.meta.id === m.id) opt.selected = true;
      select.append(opt);
    });
    select.addEventListener("change", () => {
      const nextId = select.value;
      const nextGame = getGame(nextId);
      msg = "";
      ctx.updateRoom({ game: nextId, options: getDefaultOptions(nextId) });
      ctx.postEvent(`Host switched game to ${nextGame.meta.name}.`);
    });
    switchRow.append(select);
    optsCard.append(switchRow);

    // Optional Turn Timer setting
    const timerRow = el("div", null, "opt-row");
    timerRow.append(el("span", "Turn timer", "opt-label"));
    const tg = el("div", null, "chip-group");
    [
      { label: "Off", value: 0 },
      { label: "30s", value: 30 },
      { label: "60s", value: 60 }
    ].forEach((c) => {
      const cur = Number(room.turnTimer || 0);
      const b = el("button", c.label, "chip" + (cur === c.value ? " on" : ""), () => {
        ctx.updateRoom({ turnTimer: c.value });
      });
      b.type = "button";
      tg.append(b);
    });
    timerRow.append(tg);
    optsCard.append(timerRow);

    if (typeof game.renderOptions === "function") {
      optsCard.append(
        game.renderOptions(opts, (patch) => {
          ctx.updateRoom({ options: { ...opts, ...patch } });
        })
      );
    }
    container.append(optsCard);
  } else {
    const det = el("details", null, "rules-details surface-rules");
    det.open = true;
    det.append(el("summary", `How to play ${m.name}`));
    const ul = el("ul", null, "rules-list");
    m.rules.forEach((line) => ul.append(el("li", line)));
    det.append(ul);
    container.append(det);
  }

  if (ctx.msg) container.append(el("p", ctx.msg, ctx.msgType === "err" ? "msg-banner err" : "msg-banner"));

  if (isHost) {
    const startBtn = el("button", `Start ${m.name}`, "btn go", () => {
      playSfx("turn");
      ctx.postEvent(`${m.name} match started!`);
      game.start(ctx);
    });
    startBtn.type = "button";
    startBtn.disabled = !ready;
    container.append(startBtn);
  } else {
    container.append(el("p", `Waiting for ${nameOf(room.host)} to start the game…`, "note center"));
  }
}

function renderRoom(app) {
  if (!room) {
    cleanupActiveGame();
    app.append(renderBrand(true), el("p", "Loading room…", "note center"));
    return;
  }

  const ctx = makeCtx();
  const game = getGame(room.game || DEFAULT_GAME_ID);
  if (activeGameModule && activeGameModule !== game) cleanupActiveGame();
  activeGameModule = game;

  const bodyClass = typeof game.getBodyClass === "function" ? game.getBodyClass(room) : "";
  document.body.className = bodyClass;
  document.documentElement.style.setProperty("--active-accent", game.meta.accent);

  const chatNote =
    game.meta.id === "mafia" && room.phase === "night"
      ? "Night phase — keep your secret role quiet!"
      : ctx.isSpectator
        ? "You are spectating this round."
        : "";
  syncChatMeta({ count: ctx.playerIds.length + ctx.spectatorIds.length, note: chatNote });

  const topBar = el("header", null, "room-topbar");
  const info = el("div", null, "room-info");
  info.append(
    el("strong", code, "tb-code"),
    el("span", `${game.meta.name} · ${ctx.nameOf(my)}${ctx.isSpectator ? " (Spectator)" : ""}`, "tb-meta")
  );
  const actions = el("div", null, "tb-actions");
  if (ctx.isHost && room.phase !== "lobby" && typeof game.skipTurn === "function" && typeof game.getTurnInfo === "function") {
    const tInfo = game.getTurnInfo(room);
    if (tInfo && tInfo.playerId) {
      const skipBtn = el("button", "Skip", "tb-btn", () => game.skipTurn(ctx));
      skipBtn.type = "button";
      skipBtn.title = `Skip ${ctx.nameOf(tInfo.playerId)}'s turn`;
      actions.append(skipBtn);
    }
  }
  if (ctx.isHost && room.phase !== "lobby") {
    const backLobby = el("button", "Lobby", "tb-btn", () => {
      if (window.confirm("End this round and return everyone to the lobby?")) {
        cleanupActiveGame();
        ctx.postEvent("Host returned room to lobby.");
        game.playAgain(ctx);
      }
    });
    backLobby.type = "button";
    actions.append(backLobby);
  }
  const leaveBtn = el("button", "Leave", "tb-btn", () => {
    if (room.phase !== "lobby" && !window.confirm("Leave this game room?")) return;
    leaveRoom();
  });
  leaveBtn.type = "button";
  actions.append(leaveBtn);
  topBar.append(info, actions);
  app.append(topBar);

  // Live Reaction Burst Bar + Turn Timer strip during active play
  if (room.phase !== "lobby") {
    const bar = el("div", null, "match-meta-bar");
    const burstRow = el("div", null, "burst-bar");
    BURST_EMOJIS.forEach((em) => {
      const b = el("button", em, "burst-btn", () => sendBurst(em));
      b.type = "button";
      b.setAttribute("aria-label", `React ${em}`);
      burstRow.append(b);
    });
    bar.append(burstRow);

    const limitSec = Number(room.turnTimer || 0);
    if (limitSec > 0 && typeof game.getTurnInfo === "function") {
      const tInfo = game.getTurnInfo(room);
      if (tInfo && tInfo.playerId) {
        const clock = el("span", `${limitSec}s`, "turn-clock-pill");
        clock.id = "turn-clock-pill";
        bar.append(clock);
        startTurnClock(limitSec, tInfo.playerId === my);
      } else stopTurnClock();
    } else {
      stopTurnClock();
    }
    app.append(bar);
  } else {
    stopTurnClock();
  }

  if (ctx.isSpectator) {
    app.append(
      el("div", "Spectator Mode — Watching live. Host can bring you in when the next round returns to the lobby.", "msg-banner spectator-banner")
    );
  } else if (!ctx.players[my]) {
    app.append(
      el("p", "You are not currently in this room.", "msg-banner err"),
      el("button", "Back to home", "btn ghost", leaveRoom)
    );
    return;
  }

  const stage = el("div", null, "stage" + (ctx.isSpectator && room.phase !== "lobby" ? " spectator-stage" : ""));
  if (room.phase === "lobby") {
    cleanupActiveGame();
    renderLobby(stage, ctx, game);
  } else {
    game.render(stage, ctx);
  }
  app.append(stage);
}

function startTurnClock(limitSec, isMine) {
  stopTurnClock();
  const tick = () => {
    const pill = document.getElementById("turn-clock-pill");
    if (!pill) return;
    const elapsed = Math.floor((Date.now() - turnStartedAt) / 1000);
    const left = Math.max(0, limitSec - elapsed);
    pill.textContent = `${isMine ? "Your turn · " : ""}${left}s`;
    pill.classList.toggle("urgent", left <= 8);
  };
  tick();
  turnClockInterval = setInterval(tick, 500);
}

function render() {
  const app = $("app");
  if (!app) return;

  // Preserve active NPAT or Draw & Guess input DOM when only remote data changed
  if (room && room.game === "npat" && room.phase === "play" && navTab === "room") {
    const existing = document.getElementById("npat-play-root");
    const expectedKey = `${code}-${room.npat?.matchId || 0}-${room.round || 1}`;
    if (existing && existing.dataset.key === expectedKey) {
      getGame("npat").render(existing.parentElement, makeCtx());
      return;
    }
  }
  if (room && room.game === "drawguess" && room.phase === "play" && navTab === "room") {
    const existing = document.getElementById("dg-play-root");
    const expectedKey = `${code}-${room.dg?.matchId || 0}-${room.dg?.round || 1}-${room.dg?.drawer || ""}`;
    if (existing && existing.dataset.key === expectedKey) {
      getGame("drawguess").render(existing.parentElement, makeCtx());
      return;
    }
  }
  if (room && room.game === "roadrash" && room.phase === "race" && navTab === "room") {
    const existing = document.getElementById("rr-play-root");
    const expectedKey = `${code}-${room.rr?.matchId || 0}`;
    if (existing && existing.dataset.key === expectedKey) {
      getGame("roadrash").render(existing.parentElement, makeCtx());
      return;
    }
  }

  if (navTab !== "chat" || soloGameId) {
    unmountEmbeddedChat();
  }

  app.textContent = "";

  if (soloGameId) {
    setChatFabAllowed(false);
    updateBottomNav({ show: false });
    updateBackFab({ show: true, mode: "corner" });
    const game = getGame(soloGameId);
    if (activeGameModule && activeGameModule !== game) cleanupActiveGame();
    activeGameModule = game;
    document.body.className = "";
    app.classList.add("wide");
    const opts = draftOptions[game.meta.id] || getDefaultOptions(game.meta.id);
    game.renderSolo(app, opts, () => {
      soloGameId = null;
      cleanupActiveGame();
      app.classList.remove("wide");
      render();
    });
    return;
  }

  app.classList.remove("wide");
  app.classList.toggle("games-wide", navTab === "games");
  document.body.className = "";

  if (!isConfigured || initError) {
    setChatFabAllowed(false);
    updateBottomNav({ show: false });
    updateBackFab({ show: false });
    app.append(
      renderBrand(false),
      el(
        "p",
        initError
          ? `Could not connect to Firebase: ${initError.message}`
          : "Paste your Firebase config into js/firebase.js first.",
        "msg-banner err"
      )
    );
    return;
  }

  const inActiveMatch = Boolean(code && room && room.phase !== "lobby");

  if (inActiveMatch && navTab === "room") {
    setChatFabAllowed(true);
    updateBottomNav({ show: false });
    updateBackFab({ show: true, mode: "beside-chat" });
    renderRoom(app);
    return;
  }

  setChatFabAllowed(false);
  if (navTab === "games") {
    cleanupActiveGame();
    renderGamesView(app);
  } else if (navTab === "chat") {
    renderChatTabView(app);
  } else if (navTab === "profile") {
    renderProfileView(app);
  } else if (code) {
    renderRoom(app);
  } else {
    cleanupActiveGame();
    renderRoomSetupView(app);
  }
  updateBottomNav({ show: true });
  const canGoBack = navTab !== "games" || qrOpen || Boolean(searchQuery.trim()) || activeFilter !== "all";
  updateBackFab({ show: canGoBack, mode: "with-nav" });
}

// Register PWA Service Worker & install prompt listener
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (navTab === "profile") render();
});
window.addEventListener("focus", clearTitleFlash);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) clearTitleFlash();
});

applyTheme(themeMode);
initBurstLayer($("burst-root"));
initChat($("chat-root"));
initBottomNav($("nav-root"));
initBackFab();
setUnreadListener((count) => {
  chatUnread = count;
  updateBottomNav({ show: !navRootEl.hidden });
});
checkHashInvite();
ensureLoungeChatIfIdle();
window.addEventListener("hashchange", () => {
  if (!code) {
    checkHashInvite();
    render();
  }
});
render();
