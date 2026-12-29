import { db, isConfigured, initError, roomRef, set, get, update, onValue, remove } from "./firebase.js";
import { GAMES, MULTIPLAYER_GAMES, getGame, getDefaultOptions, DEFAULT_GAME_ID } from "./registry.js";
import { initChat, attachRoomChat, syncChatMeta, detachRoomChat } from "./chat.js";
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

let code = null;
let room = null;
let unsub = null;
let msg = "";
let msgType = "err";

// Home screen state
let homeTab = "create"; // "create" | "join"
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

GAMES.forEach((g) => {
  draftOptions[g.meta.id] = getDefaultOptions(g.meta.id);
});

// Auto-fill join code from URL hash invite link (e.g. #ABCD)
function checkHashInvite() {
  const raw = (location.hash || "").replace(/^#/, "").trim().toUpperCase();
  if (/^[A-Z]{4}$/.test(raw)) {
    draftJoinCode = raw;
    homeTab = "join";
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
  if (location.hash) {
    try {
      history.replaceState(null, "", location.pathname + location.search);
    } catch {
      location.hash = "";
    }
  }
  render();

  // If leaving during lobby, remove player cleanly and hand off host (or delete empty room)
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
    note: ""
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
  const h1 = el("h1", "Friends Games", "brand-title");
  titleWrap.append(h1);
  if (!showCompact) {
    titleWrap.append(el("p", "Office breaks, card nights & party rooms.", "brand-sub"));
  }
  brandRow.append(mark, titleWrap);
  header.append(brandRow);
  return header;
}

function renderHome(app) {
  document.body.className = "";
  app.append(renderBrand(false));

  // Player name input card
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
    if (homeTab === "join") {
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

  // Mode Tabs
  const tabs = el("div", null, "mode-tabs");
  const createTab = el("button", "Create a Room", "mode-tab" + (homeTab === "create" ? " on" : ""), () => {
    homeTab = "create";
    msg = "";
    render();
  });
  createTab.type = "button";
  const joinTab = el("button", "Join with Code", "mode-tab" + (homeTab === "join" ? " on" : ""), () => {
    homeTab = "join";
    msg = "";
    render();
  });
  joinTab.type = "button";
  tabs.append(createTab, joinTab);
  app.append(tabs);

  if (msg) app.append(el("p", msg, msgType === "err" ? "msg-banner err" : "msg-banner"));

  if (homeTab === "join") {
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
    if (busy === "join") joinBtn.setAttribute("aria-busy", "true");
    joinCard.append(
      codeLabel,
      codeInput,
      el("p", "The room automatically opens whichever game your host picked.", "note"),
      joinBtn
    );
    app.append(joinCard);
    app.append(el("footer", "Friends Games · Real-time rooms · Works on phone & desktop", "site-footer"));
    return;
  }

  // Create flow: Step 1 Pick a Game
  const pickHead = el("div", null, "section-row");
  pickHead.append(
    el("h2", "Choose a game", "section-head"),
    el("span", `${GAMES.length} games`, "section-meta")
  );
  app.append(pickHead);

  const grid = el("div", null, "game-grid");
  GAMES.forEach((game) => {
    const m = game.meta;
    const isSelected = m.id === selectedGameId;
    const card = el("button", null, "game-card" + (isSelected ? " selected" : ""), () => {
      selectedGameId = m.id;
      msg = "";
      render();
    });
    card.type = "button";
    card.setAttribute("aria-pressed", isSelected ? "true" : "false");
    card.style.setProperty("--game-accent", m.accent);

    const top = el("div", null, "gc-top");
    const iconBox = el("span", null, "gc-icon");
    iconBox.append(svgIcon(m.icon));
    top.append(
      iconBox,
      el("span", m.solo ? "Solo · 1 player" : `${m.minPlayers}–${m.maxPlayers} players`, "gc-players")
    );

    const body = el("div", null, "gc-body");
    body.append(
      el("span", m.name, "gc-title"),
      el("span", m.tag, "gc-tag"),
      el("span", m.shortDesc, "gc-desc")
    );

    if (m.cover) {
      const media = el("div", null, "gc-media");
      const img = document.createElement("img");
      img.src = m.cover;
      img.alt = m.name;
      img.className = "gc-img";
      img.loading = "lazy";
      img.decoding = "async";
      media.append(img);
      card.append(media);
    }
    card.append(top, body);
    grid.append(card);
  });
  app.append(grid);

  // Step 2: Configure Selected Game & Create Room (or Play Solo)
  const activeGame = getGame(selectedGameId);
  const isSolo = Boolean(activeGame.meta.solo);
  const setup = el("section", null, "surface setup-card");
  setup.style.setProperty("--game-accent", activeGame.meta.accent);

  const setupHead = el("div", null, "setup-head");
  const titleCol = el("div");
  titleCol.append(
    el("span", isSolo ? "Game settings" : "Room settings", "setup-kicker"),
    el("h3", activeGame.meta.name, "setup-title")
  );
  setupHead.append(
    titleCol,
    el("span", isSolo ? "Solo · No room needed" : `${activeGame.meta.minPlayers}–${activeGame.meta.maxPlayers} players`, "badge badge-soft")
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

  // Expandable rules (keeps open state when tweaking options)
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
  if (!isSolo && busy === "create") createBtn.setAttribute("aria-busy", "true");
  setup.append(createBtn);
  app.append(setup);
  app.append(el("footer", "Friends Games · Real-time rooms & solo stealth arcade", "site-footer"));
}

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

  // Players list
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

  // Host game switch + live options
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
      ctx.updateRoom({
        game: nextId,
        options: getDefaultOptions(nextId)
      });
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
    // Non-host rules preview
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
  if (activeGameModule && activeGameModule !== game) {
    cleanupActiveGame();
  }
  activeGameModule = game;

  const bodyClass = typeof game.getBodyClass === "function" ? game.getBodyClass(room) : "";
  document.body.className = bodyClass;
  document.documentElement.style.setProperty("--active-accent", game.meta.accent);

  const chatNote =
    game.meta.id === "mafia" && room.phase === "night"
      ? "Night phase — keep your secret role quiet!"
      : "";
  syncChatMeta({ count: ctx.playerIds.length, note: chatNote });

  // Room top bar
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
  if (room && room.game === "npat" && room.phase === "play") {
    const existing = document.getElementById("npat-play-root");
    const expectedKey = `${code}-${room.npat?.matchId || 0}-${room.round || 1}`;
    if (existing && existing.dataset.key === expectedKey) {
      const game = getGame("npat");
      game.render(existing.parentElement, makeCtx());
      return;
    }
  }

  app.textContent = "";

  if (soloGameId) {
    detachRoomChat();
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

  if (!isConfigured || initError) {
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

  if (!code) {
    cleanupActiveGame();
    detachRoomChat();
    renderHome(app);
  } else {
    renderRoom(app);
  }
}

initChat($("chat-root"));
checkHashInvite();
window.addEventListener("hashchange", () => {
  if (!code) {
    checkHashInvite();
    render();
  }
});
render();
