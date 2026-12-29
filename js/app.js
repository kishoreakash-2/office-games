import { isConfigured, initError, roomRef, set, get, update, onValue, remove } from "./firebase.js";
import { GAMES, MULTIPLAYER_GAMES, getGame, getDefaultOptions, DEFAULT_GAME_ID } from "./registry.js";
import {
  AVATAR_TONES,
  initChat,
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
import {
  $,
  el,
  svgIcon,
  makeRoomCode,
  storageGet,
  storageSet,
  getPlayerId,
  copyText,
  sanitizeFirebaseObj
} from "./utils.js";

const my = getPlayerId();

// Icons for search bar & floating bottom pill nav
const ICO_SEARCH = `<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>`;
const ICO_CLOSE = `<path d="M18 6 6 18M6 6l12 12"/>`;
const ICO_GAMES = `<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>`;
const ICO_CHAT = `<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.34-4-.95L3 21l1.45-5.1A8.5 8.5 0 1 1 21 12Z"/>`;
const ICO_ROOM = `<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M12 8v8M8 12h8"/>`;
const ICO_PROFILE = `<circle cx="12" cy="8" r="4"/><path d="M4 20c1.8-4 14.2-4 16 0"/>`;
const ICO_CHEVRON = `<path d="m9 6 6 6-6 6"/>`;
const ICO_SUN = `<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2m-7.07-2.93 1.41-1.41m11.32-11.32 1.41-1.41M2 12h2m16 0h2m-2.93 7.07-1.41-1.41M6.34 6.34 4.93 4.93"/>`;
const ICO_MOON = `<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>`;

let themeMode = storageGet("fgTheme", "light") === "dark" ? "dark" : "light";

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
  unoflip: ["multi", "cards"],
  bluff: ["multi", "cards"],
  ludo: ["multi", "party"],
  citadels: ["multi", "cards"],
  manager: ["solo"],
  vouching: ["solo"]
};

const FILTER_CHIPS = [
  { id: "all", label: "All" },
  { id: "multi", label: "Multiplayer" },
  { id: "solo", label: "Solo" },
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
let busy = null; // "create" | "join" | null
let rulesOpen = false;
let chatUnread = 0;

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

// Auto-fill join code from URL hash invite link (e.g. #ABCD)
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
  if (copyTimer) clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copyFeedback = "";
    render();
  }, 1800);
  render();
}

function cleanupActiveGame() {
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

function switchNavTab(tab) {
  navTab = tab;
  msg = "";
  render();
  window.scrollTo(0, 0);
}

function openGameInRoom(gameId) {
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
  detachRoomChat();
  code = null;
  room = null;
  msg = "";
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

  if (leavingCode && leavingRoom && leavingRoom.phase === "lobby") {
    try {
      const players = leavingRoom.players || {};
      const others = Object.keys(players)
        .filter((id) => id !== my)
        .sort((a, b) => (players[a]?.joinedAt || 0) - (players[b]?.joinedAt || 0));
      if (others.length === 0) {
        await remove(roomRef(leavingCode));
      } else {
        const up = { [`players/${my}`]: null };
        if (leavingRoom.host === my) up.host = others[0];
        await update(roomRef(leavingCode), up);
      }
    } catch {
      // Ignore cleanup failures when offline
    }
  }
}

function enterRoom(c) {
  code = c.toUpperCase();
  msg = "";
  navTab = "room";
  if (unsub) unsub();
  try {
    history.replaceState(null, "", "#" + code);
  } catch {
    location.hash = code;
  }
  attachRoomChat({
    code,
    my,
    getName: () => room?.players?.[my]?.name || draftName || "Player",
    count: Object.keys(room?.players || {}).length,
    note: "",
    lounge: false
  });
  unsub = onValue(
    roomRef(code),
    (snap) => {
      room = snap.val();
      if (!room) {
        cleanupActiveGame();
        detachRoomChat();
        msg = "This room no longer exists.";
        msgType = "err";
        code = null;
        navTab = "room";
        if (unsub) {
          unsub();
          unsub = null;
        }
      }
      render();
    },
    (err) => {
      msg = err?.message || "Connection lost. Please check your network.";
      msgType = "err";
      render();
    }
  );
  render();
}

async function createRoom() {
  if (busy) return;
  const name = draftName.trim();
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

  const game = getGame(selectedGameId);
  const options = { ...getDefaultOptions(selectedGameId), ...(draftOptions[selectedGameId] || {}) };
  busy = "create";
  msg = "";
  render();

  try {
    let c = makeRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await get(roomRef(c));
      if (!existing.exists()) break;
      c = makeRoomCode();
    }

    const payload = sanitizeFirebaseObj({
      host: my,
      game: game.meta.id,
      options,
      phase: "lobby",
      createdAt: Date.now(),
      players: {
        [my]: { name, alive: true, joinedAt: Date.now() }
      }
    });
    await set(roomRef(c), payload);
    bumpRoomsStat();
    busy = null;
    enterRoom(c);
  } catch (err) {
    busy = null;
    msg = "Could not create room: " + (err?.message || "check connection.");
    msgType = "err";
    render();
  }
}

async function joinRoom() {
  if (busy) return;
  const name = draftName.trim();
  const c = draftJoinCode.trim().toUpperCase();
  if (!name || c.length !== 4) {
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
      busy = null;
      msg = "That game has already started.";
      msgType = "err";
      render();
      return;
    }
    if (Object.keys(players).length >= game.meta.maxPlayers && !alreadyIn) {
      busy = null;
      msg = `Room is full (${game.meta.maxPlayers} players max for ${game.meta.name}).`;
      msgType = "err";
      render();
      return;
    }
    if (!alreadyIn) {
      await update(roomRef(c, `players/${my}`), { name, alive: true, joinedAt: Date.now() });
      bumpRoomsStat();
    } else if (players[my].name !== name) {
      await update(roomRef(c, `players/${my}`), { name });
    }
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
  const playerIds = Object.keys(players).sort((a, b) => (players[a]?.joinedAt || 0) - (players[b]?.joinedAt || 0));
  const nameOf = (id) => (players[id] || {}).name || "?";
  const aliveIds = playerIds.filter((id) => players[id]?.alive !== false);
  const isHost = room?.host === my;

  return {
    code,
    room,
    my,
    isHost,
    players,
    playerIds,
    aliveIds,
    nameOf,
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

/* ===== Persistent Floating Bottom Pill Nav (Matches Sketch) ===== */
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

/* ===== Tab 1: Games Feed with Sticky "Game Search" Pill ===== */
function filterGames() {
  const q = searchQuery.trim().toLowerCase();
  const byCat = GAMES.filter((g) => {
    const cats = GAME_CATS[g.meta.id] || [];
    return activeFilter === "all" || cats.includes(activeFilter);
  });
  if (!q) return byCat;

  const titleMatches = byCat.filter((g) =>
    g.meta.name.toLowerCase().includes(q)
  );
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
      el("p", "Try searching Bluff, UNO, Mafia, Vouching, or Snake.", "note center")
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

  // Top wide featured banner card (matches top large rectangle in sketch)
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

  // Compact horizontal stacked feed cards (matches rectangular rows below search in sketch)
  const listHead = el("div", null, "section-row");
  listHead.append(
    el("h2", isFiltering ? "Search results" : "All games", "section-head"),
    el("span", `${list.length} ${list.length === 1 ? "game" : "games"}`, "section-meta")
  );
  slot.append(listHead);

  const stack = el("div", null, "feed-stack");
  list.forEach((game) => {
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
    topLine.append(
      el("strong", m.name, "fg-title"),
      el("span", m.solo ? "Solo" : `${m.minPlayers}–${m.maxPlayers}p`, "fg-badge" + (m.solo ? " solo" : ""))
    );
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
  // Sticky rounded pill "Game Search" bar at the very top (matches sketch!)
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

  searchInput.addEventListener("input", () => {
    searchQuery = searchInput.value;
    clearBtn.hidden = !searchQuery;
    buildGamesFeed(feedSlot);
  });
  clearBtn.addEventListener("click", () => {
    searchQuery = "";
    searchInput.value = "";
    clearBtn.hidden = true;
    buildGamesFeed(feedSlot);
    searchInput.focus();
  });

  searchForm.append(searchInput, clearBtn, iconWrap);
  searchBar.append(searchForm);

  // Quick category chips directly under search bar
  const chipRow = el("div", null, "filter-row");
  FILTER_CHIPS.forEach((fc) => {
    const chip = el("button", fc.label, "filter-chip" + (activeFilter === fc.id ? " on" : ""), () => {
      activeFilter = fc.id;
      syncFilterChips();
      buildGamesFeed(feedSlot);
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
  if (!code) {
    ensureLoungeChatIfIdle();
  }
  const topHint = el("div", null, "chat-tab-bar");
  const label = code ? `Connected to Room ${code}` : "Global Squad Lounge";
  topHint.append(el("strong", label, "chat-tab-label"));
  if (!code) {
    const goRoom = el("button", "Create / Join Room", "tb-btn", () => switchNavTab("room"));
    goRoom.type = "button";
    topHint.append(goRoom);
  } else {
    const goRoom = el("button", "Back to Lobby", "tb-btn", () => switchNavTab("room"));
    goRoom.type = "button";
    topHint.append(goRoom);
  }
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

  // Player Name card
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

    const joinBtn = el("button", busy === "join" ? "Joining room…" : "Join Room", "btn go", joinRoom);
    joinBtn.type = "button";
    joinBtn.disabled = busy !== null;
    joinCard.append(
      codeLabel,
      codeInput,
      el("p", "Opens whichever game your host selected, complete with live room chat.", "note"),
      joinBtn
    );
    app.append(joinCard);
    return;
  }

  // Create flow: compact horizontal game picker strip + options card
  const stripLabel = el("div", null, "section-row");
  stripLabel.append(
    el("h2", "Pick a game", "section-head"),
    el("span", `${GAMES.length} games`, "section-meta")
  );
  app.append(stripLabel);

  const chipStrip = el("div", null, "room-game-strip");
  GAMES.forEach((g) => {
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
    chipStrip.append(btn);
  });
  app.append(chipStrip);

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
        createRoom();
      }
    }
  );
  createBtn.type = "button";
  createBtn.disabled = !isSolo && busy !== null;
  setup.append(createBtn);
  app.append(setup);
}

/* ===== Tab 4: Instagram-style Profile ===== */
function renderProfileView(app) {
  const toneIdx = getMyAvatarToneIndex();
  const tone = AVATAR_TONES[toneIdx] || AVATAR_TONES[0];
  const displayName = (draftName || "").trim() || "Player";
  const initial = displayName.charAt(0).toUpperCase() || "P";
  const snakeBest = getBestScore("fgManagerBest");
  const vouchBest = getBestScore("fgVouchingBest");
  const roomsCount = getBestScore("fgRoomsJoined");

  const card = el("section", null, "surface profile-card");
  const head = el("div", null, "profile-head");
  const av = el("span", initial, "profile-avatar");
  av.style.backgroundColor = tone.bg;
  av.style.color = tone.fg;

  const idCol = el("div", null, "profile-id-col");
  idCol.append(
    el("h2", displayName, "profile-name"),
    el("span", `Player · #${String(my).slice(0, 4).toUpperCase()}`, "profile-handle")
  );
  head.append(av, idCol);
  card.append(head);

  // 3-column Instagram-style stats strip
  const stats = el("div", null, "profile-stats");
  [
    { val: String(roomsCount), label: "Rooms" },
    { val: snakeBest ? String(snakeBest) : "—", label: "Best Snake" },
    { val: vouchBest ? String(vouchBest) : "—", label: "Best Audit" }
  ].forEach((s) => {
    const cell = el("div", null, "pstat-cell");
    cell.append(el("strong", s.val, "pstat-val"), el("span", s.label, "pstat-label"));
    stats.append(cell);
  });
  card.append(stats);

  // Editable Name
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

  // Avatar Palette Swatch Picker (Daisy Creative Co. colors!)
  const swLabel = el("span", "Chat avatar color", "field-label profile-sw-label");
  const swRow = el("div", null, "avatar-swatches");
  AVATAR_TONES.forEach((t, i) => {
    const sw = el("button", i === toneIdx ? "✓" : "", "av-swatch" + (i === toneIdx ? " on" : ""), () => {
      setMyAvatarToneIndex(i);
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

  // Appearance (Light / Dark Mode Toggle)
  const themeCard = el("section", null, "surface profile-theme-card");
  const themeText = el("div", null, "theme-text");
  themeText.append(
    el("span", "Appearance", "setup-kicker"),
    el("strong", themeMode === "dark" ? "Dark Mode" : "Light Mode", "theme-current")
  );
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
      render();
    });
    btn.type = "button";
    btn.setAttribute("aria-pressed", themeMode === opt.id ? "true" : "false");
    btn.append(svgIcon(opt.icon, "theme-ico"), el("span", opt.label));
    themeToggle.append(btn);
  });

  themeCard.append(themeText, themeToggle);
  app.append(themeCard);

  // Active Room shortcut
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

  // Solo Quick-Play Shelf
  const soloCard = el("section", null, "surface profile-quick");
  soloCard.append(el("span", "Quick solo breaks", "setup-kicker"));
  const soloGrid = el("div", null, "profile-solo-grid");
  GAMES.filter((g) => g.meta.solo).forEach((g) => {
    const btn = el("button", null, "profile-solo-btn", () => {
      soloGameId = g.meta.id;
      render();
      window.scrollTo(0, 0);
    });
    btn.type = "button";
    btn.append(
      el("strong", g.meta.name),
      el("span", g.meta.id === "manager" ? `Best: ${snakeBest}` : `Best: ${vouchBest}`)
    );
    soloGrid.append(btn);
  });
  soloCard.append(soloGrid);
  app.append(soloCard);
  app.append(el("footer", "Friends Games · Real-time rooms & live squad chat", "site-footer"));
}

/* ===== Room Lobby & Gameplay ===== */
function renderLobby(container, ctx, game) {
  const { room, isHost, playerIds, nameOf, my } = ctx;
  const m = game.meta;
  const opts = { ...getDefaultOptions(m.id), ...(room.options || {}) };

  const codeCard = el("section", null, "surface lobby-code-card");
  codeCard.append(
    el("div", `${m.name} · ${m.tag}`, "phase-tag"),
    el("div", ctx.code, "code"),
    el("p", "Share this code or invite link with your friends.", "note center")
  );

  const shareRow = el("div", null, "share-row");
  const copyCodeBtn = el(
    "button",
    copyFeedback === "code" ? "Copied code!" : "Copy code",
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
    copyFeedback === "link" ? "Link copied!" : "Copy invite link",
    "btn ghost",
    async () => {
      await copyText(inviteUrl);
      flashCopy("link");
    }
  );
  copyLinkBtn.type = "button";
  shareRow.append(copyCodeBtn, copyLinkBtn);
  codeCard.append(shareRow);
  container.append(codeCard);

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
    const row = el("div", null, "player-row" + (id === my ? " is-me" : ""));
    const left = el("span", nameOf(id), "player-name");
    const tags = el("div", null, "player-tags");
    if (id === room.host) tags.append(el("span", "Host", "badge badge-gold"));
    if (id === my) tags.append(el("span", "You", "badge badge-soft"));
    row.append(left, tags);
    plList.append(row);
  });
  container.append(plList);

  if (tooMany) {
    container.append(
      el("p", `Too many players for ${m.name} (max ${m.maxPlayers}). Switch to a larger game to start.`, "msg-banner err")
    );
  } else if (!ready) {
    const need = m.minPlayers - count;
    container.append(el("p", `Waiting for ${need} more player${need === 1 ? "" : "s"} to start ${m.name}.`, "note"));
  }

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
      opt.textContent = `${g.meta.name} (${g.meta.minPlayers}–${g.meta.maxPlayers})`;
      if (g.meta.id === m.id) opt.selected = true;
      select.append(opt);
    });
    select.addEventListener("change", () => {
      const nextId = select.value;
      msg = "";
      ctx.updateRoom({ game: nextId, options: getDefaultOptions(nextId) });
    });
    switchRow.append(select);
    optsCard.append(switchRow);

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
    const startBtn = el("button", `Start ${m.name}`, "btn go", () => game.start(ctx));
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
      : "";
  syncChatMeta({ count: ctx.playerIds.length, note: chatNote });

  const topBar = el("header", null, "room-topbar");
  const info = el("div", null, "room-info");
  info.append(
    el("strong", code, "tb-code"),
    el("span", `${game.meta.name} · ${ctx.nameOf(my)}`, "tb-meta")
  );
  const actions = el("div", null, "tb-actions");
  if (ctx.isHost && room.phase !== "lobby") {
    const backLobby = el("button", "Lobby", "tb-btn", () => {
      if (window.confirm("End this round and return everyone to the lobby?")) {
        cleanupActiveGame();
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

  if (!ctx.players[my]) {
    app.append(
      el("p", "You are not currently in this room.", "msg-banner err"),
      el("button", "Back to home", "btn ghost", leaveRoom)
    );
    return;
  }

  const stage = el("div", null, "stage");
  if (room.phase === "lobby") {
    cleanupActiveGame();
    renderLobby(stage, ctx, game);
  } else {
    game.render(stage, ctx);
  }
  app.append(stage);
}

function render() {
  const app = $("app");
  if (!app) return;

  // Preserve active NPAT input DOM when only remote data changed
  if (room && room.game === "npat" && room.phase === "play" && navTab === "room") {
    const existing = document.getElementById("npat-play-root");
    const expectedKey = `${code}-${room.npat?.matchId || 0}-${room.round || 1}`;
    if (existing && existing.dataset.key === expectedKey) {
      const game = getGame("npat");
      game.render(existing.parentElement, makeCtx());
      return;
    }
  }

  // Always detach embedded chat before clearing #app so the chat DOM & draft survive!
  if (navTab !== "chat" || soloGameId) {
    unmountEmbeddedChat();
  }

  app.textContent = "";

  // Solo games take full clean screen (no bottom pill nav overlapping Snake D-pad)
  if (soloGameId) {
    setChatFabAllowed(false);
    updateBottomNav({ show: false });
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
  document.body.className = "";

  if (!isConfigured || initError) {
    setChatFabAllowed(false);
    updateBottomNav({ show: false });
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

  // During active multiplayer match on the Room tab, hide bottom nav and show floating Chat FAB
  if (inActiveMatch && navTab === "room") {
    setChatFabAllowed(true);
    updateBottomNav({ show: false });
    renderRoom(app);
    return;
  }

  // Keep bottom pill nav visible on Games, Chat, Room (lobby/create/join), and Profile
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
}

applyTheme(themeMode);
initChat($("chat-root"));
initBottomNav($("nav-root"));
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
