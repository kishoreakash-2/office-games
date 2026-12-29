import { roomRef, set, onValue } from "./firebase.js";
import { el, svgIcon, storageGet, storageSet } from "./utils.js";

const CHAT_ICON = `<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.34-4-.95L3 21l1.45-5.1A8.5 8.5 0 1 1 21 12Z"/>`;
const SEND_ICON = `<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4Z"/>`;
const CLOSE_ICON = `<path d="M18 6 6 18M6 6l12 12"/>`;
const QUICK_REACTIONS = ["😂", "🔥", "👀", "🤫", "👏", "😱", "GG!", "BLUFF!"];

export const AVATAR_TONES = [
  { name: "Navy", bg: "#223E5B", fg: "#FCF8F3" },
  { name: "Coral", bg: "#F69176", fg: "#223E5B" },
  { name: "Peach", bg: "#EBCBB0", fg: "#223E5B" },
  { name: "Mint", bg: "#E9F4EE", fg: "#223E5B" },
  { name: "Slate", bg: "#3A638C", fg: "#FCF8F3" },
  { name: "Terracotta", bg: "#D95944", fg: "#FFFFFF" }
];

let mountEl = null;
let unsubChat = null;
let activeRoomCode = null;
let isLounge = false;
let myId = null;
let getNameFn = () => "Player";
let metaNote = "";
let playerCount = 0;

let messages = []; // [{ id, uid, name, text, ts, tone }]
let seenIds = new Set();
let initialLoaded = false;
let isOpen = false;
let isEmbedded = false;
let fabAllowed = true;
let unread = 0;
let sending = false;
let draftText = "";
let chatError = "";
let onUnreadCb = null;

// Persistent DOM refs so incoming messages never steal input focus
let fabBtn = null;
let badgeEl = null;
let backdropEl = null;
let drawerEl = null;
let titleEl = null;
let subEl = null;
let closeBtn = null;
let noteEl = null;
let listEl = null;
let inputEl = null;
let sendBtn = null;

export function getMyAvatarToneIndex() {
  const raw = Number(storageGet("fgAvatarTone", "-1"));
  if (Number.isInteger(raw) && raw >= 0 && raw < AVATAR_TONES.length) return raw;
  return hashIndex(myId || "player");
}

export function setMyAvatarToneIndex(idx) {
  const safe = Math.max(0, Math.min(AVATAR_TONES.length - 1, Number(idx) || 0));
  storageSet("fgAvatarTone", String(safe));
}

function hashIndex(uid) {
  let h = 0;
  const s = String(uid || "");
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % AVATAR_TONES.length;
}

function avatarToneFor(m) {
  if (typeof m?.tone === "number" && m.tone >= 0 && m.tone < AVATAR_TONES.length) {
    return AVATAR_TONES[m.tone];
  }
  return AVATAR_TONES[hashIndex(m?.uid)];
}

function formatTime(ts) {
  if (!ts) return "";
  try {
    return new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function notifyUnread() {
  if (typeof onUnreadCb === "function") onUnreadCb(unread, isOpen || isEmbedded);
}

export function setUnreadListener(fn) {
  onUnreadCb = fn;
  notifyUnread();
}

export function getUnreadCount() {
  return unread;
}

function buildChrome() {
  if (!mountEl || fabBtn) return;
  mountEl.textContent = "";

  fabBtn = el("button", null, "chat-fab");
  fabBtn.type = "button";
  fabBtn.hidden = true;
  fabBtn.setAttribute("aria-label", "Open live room chat");
  fabBtn.append(svgIcon(CHAT_ICON, "chat-fab-ico"));
  badgeEl = el("span", "0", "chat-badge");
  badgeEl.hidden = true;
  fabBtn.append(badgeEl);
  fabBtn.addEventListener("click", () => toggleChat(true));

  backdropEl = el("div", null, "chat-backdrop");
  backdropEl.hidden = true;
  backdropEl.addEventListener("click", () => toggleChat(false));

  drawerEl = el("aside", null, "chat-drawer");
  drawerEl.hidden = true;
  drawerEl.setAttribute("aria-label", "Live chat");

  const header = el("div", null, "chat-header");
  const headText = el("div", null, "chat-head-text");
  titleEl = el("strong", "Live Chat", "chat-title");
  subEl = el("span", "Online", "chat-sub");
  headText.append(titleEl, subEl);
  closeBtn = el("button", null, "chat-close");
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close chat");
  closeBtn.append(svgIcon(CLOSE_ICON, "ico"));
  closeBtn.addEventListener("click", () => toggleChat(false));
  header.append(headText, closeBtn);

  noteEl = el("div", "", "chat-note");
  noteEl.hidden = true;

  listEl = el("div", null, "chat-list");

  const reactions = el("div", null, "chat-reactions");
  QUICK_REACTIONS.forEach((txt) => {
    const chip = el("button", txt, "chat-react-chip", () => sendMessage(txt));
    chip.type = "button";
    reactions.append(chip);
  });

  const form = el("form", null, "chat-composer");
  inputEl = document.createElement("input");
  inputEl.type = "text";
  inputEl.className = "chat-input";
  inputEl.placeholder = "Message…";
  inputEl.maxLength = 240;
  inputEl.autocomplete = "off";
  inputEl.addEventListener("input", () => {
    draftText = inputEl.value;
    updateSendState();
  });

  sendBtn = el("button", null, "chat-send");
  sendBtn.type = "submit";
  sendBtn.setAttribute("aria-label", "Send message");
  sendBtn.disabled = true;
  sendBtn.append(svgIcon(SEND_ICON, "chat-send-ico"));

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage(draftText);
  });
  form.append(inputEl, sendBtn);

  drawerEl.append(header, noteEl, listEl, reactions, form);
  mountEl.append(fabBtn, backdropEl, drawerEl);

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isOpen && !isEmbedded) toggleChat(false);
  });
}

function updateSendState() {
  if (!sendBtn) return;
  sendBtn.disabled = sending || !draftText.trim() || !activeRoomCode || Boolean(chatError);
}

function updateBadge() {
  if (!badgeEl || !fabBtn) return;
  const visibleUnread = !isOpen && !isEmbedded && unread > 0;
  if (visibleUnread) {
    badgeEl.hidden = false;
    badgeEl.textContent = unread > 9 ? "9+" : String(unread);
    fabBtn.classList.add("has-unread");
  } else {
    badgeEl.hidden = true;
    fabBtn.classList.remove("has-unread");
  }
  notifyUnread();
}

function syncFabVisibility() {
  if (!fabBtn) return;
  fabBtn.hidden = !activeRoomCode || isLounge || isOpen || isEmbedded || !fabAllowed;
}

export function setChatFabAllowed(allowed) {
  fabAllowed = Boolean(allowed);
  syncFabVisibility();
}

function updateHeader() {
  if (!titleEl || !subEl || !noteEl || !inputEl) return;
  if (isLounge) {
    titleEl.textContent = "Squad Live Chat";
    subEl.textContent = "Global lounge";
    inputEl.placeholder = "Say hi to the squad…";
  } else {
    titleEl.textContent = activeRoomCode ? `Room ${activeRoomCode} Chat` : "Room Chat";
    subEl.textContent = playerCount > 0 ? `${playerCount} online` : "Live";
    inputEl.placeholder = "Message room…";
  }
  const activeNote = chatError || metaNote;
  if (activeNote) {
    noteEl.textContent = activeNote;
    noteEl.hidden = false;
  } else {
    noteEl.hidden = true;
  }
  if (closeBtn) closeBtn.hidden = isEmbedded;
}

function scrollToBottom(force = false) {
  if (!listEl) return;
  const nearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 90;
  if (force || nearBottom) listEl.scrollTop = listEl.scrollHeight;
}

function renderMessages(forceScroll = false) {
  if (!listEl) return;
  const wasNearBottom = listEl.scrollHeight - listEl.scrollTop - listEl.clientHeight < 90;
  listEl.textContent = "";

  if (!messages.length) {
    const empty = el("div", null, "chat-empty");
    empty.append(
      el("strong", isLounge ? "Squad Lounge" : "Say hello!"),
      el(
        "span",
        isLounge
          ? "Chat before starting a room, share room codes, or drop a quick reaction."
          : "Chat, bluff, and drop quick reactions with your room."
      )
    );
    listEl.append(empty);
    return;
  }

  let prevUid = null;
  messages.forEach((m, idx) => {
    const isMe = m.uid === myId;
    const isFirstInGroup = prevUid !== m.uid;
    const nextMsg = messages[idx + 1];
    const isLastInGroup = !nextMsg || nextMsg.uid !== m.uid;
    prevUid = m.uid;

    const row = el(
      "div",
      null,
      "chat-msg" + (isMe ? " me" : " other") + (!isFirstInGroup ? " grouped" : "")
    );
    if (!isMe) {
      if (isLastInGroup) {
        const tone = avatarToneFor(m);
        const av = el("span", (m.name || "?").trim().charAt(0).toUpperCase() || "?", "chat-avatar");
        av.style.backgroundColor = tone.bg;
        av.style.color = tone.fg;
        row.append(av);
      } else {
        row.append(el("span", "", "chat-avatar spacer"));
      }
    }

    const col = el("div", null, "chat-bubble-col");
    if (!isMe && isFirstInGroup) {
      col.append(el("span", m.name || "Friend", "chat-sender"));
    }
    col.append(el("div", m.text, "chat-bubble"));
    const tsTxt = formatTime(m.ts);
    if (tsTxt && isLastInGroup) {
      col.append(el("span", tsTxt, "chat-time"));
    }
    row.append(col);
    listEl.append(row);
  });

  if (forceScroll || wasNearBottom) listEl.scrollTop = listEl.scrollHeight;
}

export function toggleChat(open) {
  if (!activeRoomCode || isEmbedded) return;
  buildChrome();
  isOpen = open === undefined ? !isOpen : Boolean(open);
  drawerEl.hidden = !isOpen;
  backdropEl.hidden = !isOpen;
  syncFabVisibility();
  if (isOpen) {
    unread = 0;
    updateBadge();
    renderMessages(true);
    setTimeout(() => inputEl && inputEl.focus(), 60);
  }
}

export function mountEmbeddedChat(containerEl) {
  if (!containerEl) return;
  buildChrome();
  isEmbedded = true;
  isOpen = false;
  unread = 0;
  drawerEl.classList.add("embedded");
  drawerEl.hidden = false;
  backdropEl.hidden = true;
  containerEl.append(drawerEl);
  syncFabVisibility();
  updateHeader();
  updateBadge();
  renderMessages(true);
}

export function unmountEmbeddedChat() {
  if (!isEmbedded || !drawerEl || !mountEl) return;
  isEmbedded = false;
  drawerEl.classList.remove("embedded");
  drawerEl.hidden = !isOpen;
  backdropEl.hidden = !isOpen;
  mountEl.append(drawerEl);
  syncFabVisibility();
  updateHeader();
  updateBadge();
}

async function sendMessage(rawText) {
  if (!activeRoomCode || sending || chatError) return;
  const text = String(rawText || "").trim().slice(0, 240);
  if (!text) return;

  sending = true;
  updateSendState();
  const key = `${String(Date.now()).padStart(14, "0")}_${String(myId || "p").slice(0, 4)}_${Math.random().toString(36).slice(2, 5)}`;
  const payload = {
    uid: myId,
    name: (getNameFn() || "Player").trim().slice(0, 14) || "Player",
    text,
    ts: Date.now(),
    tone: getMyAvatarToneIndex()
  };

  try {
    await set(roomRef(activeRoomCode, `chat/${key}`), payload);
    if (rawText === draftText) {
      draftText = "";
      if (inputEl) inputEl.value = "";
    }
    scrollToBottom(true);
  } catch {
    chatError = "Could not send message. Check connection.";
    updateHeader();
  } finally {
    sending = false;
    updateSendState();
    if ((isOpen || isEmbedded) && inputEl) inputEl.focus();
  }
}

export function initChat(containerEl) {
  mountEl = containerEl;
  buildChrome();
}

export function attachRoomChat({ code, my, getName, count = 0, note = "", lounge = false }) {
  buildChrome();
  if (activeRoomCode === code && unsubChat && isLounge === lounge) {
    myId = my;
    getNameFn = getName || getNameFn;
    syncChatMeta({ count, note });
    return;
  }
  detachRoomChat({ preserveEmbedded: isEmbedded });

  activeRoomCode = code;
  isLounge = Boolean(lounge);
  myId = my;
  getNameFn = getName || (() => "Player");
  playerCount = count;
  metaNote = note;
  chatError = "";
  messages = [];
  seenIds = new Set();
  initialLoaded = false;
  unread = 0;
  isOpen = false;

  if (!isEmbedded) {
    drawerEl.hidden = true;
    backdropEl.hidden = true;
  }
  syncFabVisibility();
  updateHeader();
  updateBadge();
  updateSendState();
  renderMessages(true);

  unsubChat = onValue(
    roomRef(code, "chat"),
    (snap) => {
      chatError = "";
      const val = snap.val() || {};
      const next = Object.entries(val)
        .map(([id, m]) => ({
          id,
          uid: m?.uid || "",
          name: m?.name || "Friend",
          text: String(m?.text || ""),
          ts: Number(m?.ts || 0),
          tone: typeof m?.tone === "number" ? m.tone : undefined
        }))
        .filter((m) => m.text.length > 0)
        .sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))
        .slice(-80);

      let newFromOthers = 0;
      next.forEach((m) => {
        if (!seenIds.has(m.id)) {
          seenIds.add(m.id);
          if (initialLoaded && m.uid !== myId) newFromOthers += 1;
        }
      });
      initialLoaded = true;
      messages = next;

      if (!isOpen && !isEmbedded && newFromOthers > 0) {
        unread += newFromOthers;
        if (fabBtn && !fabBtn.hidden) {
          fabBtn.classList.remove("bump");
          void fabBtn.offsetWidth;
          fabBtn.classList.add("bump");
        }
      }
      updateHeader();
      updateBadge();
      updateSendState();
      renderMessages(false);
    },
    () => {
      if (isLounge) {
        chatError = "Create or join a room to start live chat.";
        updateHeader();
        updateSendState();
      }
    }
  );
}

export function syncChatMeta({ count = 0, note = "" }) {
  playerCount = count;
  metaNote = note;
  updateHeader();
}

export function detachRoomChat({ preserveEmbedded = false } = {}) {
  if (unsubChat) {
    unsubChat();
    unsubChat = null;
  }
  activeRoomCode = null;
  isLounge = false;
  chatError = "";
  messages = [];
  seenIds = new Set();
  initialLoaded = false;
  unread = 0;
  isOpen = false;
  draftText = "";
  metaNote = "";
  if (inputEl) inputEl.value = "";
  if (!preserveEmbedded) {
    unmountEmbeddedChat();
  }
  if (drawerEl && !isEmbedded) drawerEl.hidden = true;
  if (backdropEl && !isEmbedded) backdropEl.hidden = true;
  syncFabVisibility();
  updateBadge();
}
