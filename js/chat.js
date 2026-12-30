import { roomRef, set, onValue, remove } from "./firebase.js";
import { el, svgIcon, storageGet, storageSet } from "./utils.js";
import { playSfx } from "./sound.js";

const CHAT_ICON = `<path d="M21 12a8.5 8.5 0 0 1-8.5 8.5c-1.4 0-2.8-.34-4-.95L3 21l1.45-5.1A8.5 8.5 0 1 1 21 12Z"/>`;
const SEND_ICON = `<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4Z"/>`;
const CLOSE_ICON = `<path d="M18 6 6 18M6 6l12 12"/>`;
const REPLY_ICON = `<path d="M9 14 4 9l5-5"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>`;
const QUICK_REACTIONS = ["😂", "🔥", "👀", "🤫", "👏", "😱", "GG!", "BLUFF!"];
export const BURST_EMOJIS = ["👏", "😂", "😱", "🔥"];

export const AVATAR_TONES = [
  { name: "Navy", bg: "#223E5B", fg: "#FCF8F3" },
  { name: "Coral", bg: "#F69176", fg: "#223E5B" },
  { name: "Peach", bg: "#EBCBB0", fg: "#223E5B" },
  { name: "Mint", bg: "#E9F4EE", fg: "#223E5B" },
  { name: "Slate", bg: "#3A638C", fg: "#FCF8F3" },
  { name: "Terracotta", bg: "#D95944", fg: "#FFFFFF" }
];

let mountEl = null;
let burstRootEl = null;
let unsubChat = null;
let unsubTyping = null;
let unsubBursts = null;
let typingStopTimer = null;
let lastTypingSent = 0;

let activeRoomCode = null;
let isLounge = false;
let myId = null;
let getNameFn = () => "Player";
let metaNote = "";
let playerCount = 0;

let messages = []; // [{ id, uid, name, text, ts, tone, kind, replyTo }]
let seenIds = new Set();
let seenBurstIds = new Set();
let burstInitialLoaded = false;
let typingOthers = [];
let initialLoaded = false;
let isOpen = false;
let isEmbedded = false;
let fabAllowed = true;
let unread = 0;
let sending = false;
let draftText = "";
let replyTarget = null; // { id, name, text }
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
let typingEl = null;
let replyBarEl = null;
let replyBarTextEl = null;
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

export function initBurstLayer(containerEl) {
  burstRootEl = containerEl;
}

function spawnBurstVisual(emoji, senderName) {
  if (!burstRootEl) return;
  const node = el("div", null, "burst-float");
  node.style.left = `${14 + Math.random() * 72}%`;
  node.style.setProperty("--burst-drift", `${(Math.random() - 0.5) * 60}px`);
  node.append(el("span", emoji, "burst-emoji"));
  if (senderName) node.append(el("span", senderName, "burst-tag"));
  burstRootEl.append(node);
  setTimeout(() => node.remove(), 2200);
}

export async function sendBurst(emoji) {
  if (!activeRoomCode || isLounge) return;
  const name = (getNameFn() || "Player").trim().slice(0, 12) || "Player";
  const id = `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  playSfx("pop");
  try {
    await set(roomRef(activeRoomCode, `bursts/${id}`), {
      emoji: String(emoji || "👏").slice(0, 4),
      name,
      uid: myId,
      ts: Date.now()
    });
  } catch {
    // ignore offline burst failure
  }
}

export async function postSystemEvent(targetCode, text) {
  const roomCode = targetCode || activeRoomCode;
  if (!roomCode || roomCode === "LOUNGE") return;
  const clean = String(text || "").trim().slice(0, 180);
  if (!clean) return;
  const key = `${String(Date.now()).padStart(14, "0")}_sys_${Math.random().toString(36).slice(2, 6)}`;
  try {
    await set(roomRef(roomCode, `chat/${key}`), {
      uid: "system",
      name: "Match",
      kind: "system",
      text: clean,
      ts: Date.now()
    });
  } catch {
    // non-fatal event post
  }
}

function clearReplyTarget() {
  replyTarget = null;
  if (replyBarEl) replyBarEl.hidden = true;
}

function setReplyTarget(m) {
  if (!m || m.kind === "system") return;
  replyTarget = {
    id: m.id,
    name: m.name || "Friend",
    text: String(m.text || "").slice(0, 72)
  };
  if (replyBarEl && replyBarTextEl) {
    replyBarTextEl.textContent = `Replying to ${replyTarget.name}: ${replyTarget.text}`;
    replyBarEl.hidden = false;
  }
  if (inputEl) inputEl.focus();
}

function signalTyping(active) {
  if (!activeRoomCode || !myId) return;
  const now = Date.now();
  if (active) {
    if (now - lastTypingSent > 1800) {
      lastTypingSent = now;
      set(roomRef(activeRoomCode, `typing/${myId}`), {
        name: (getNameFn() || "Player").trim().slice(0, 14) || "Player",
        ts: now
      }).catch(() => {});
    }
    if (typingStopTimer) clearTimeout(typingStopTimer);
    typingStopTimer = setTimeout(() => signalTyping(false), 3200);
  } else {
    lastTypingSent = 0;
    if (typingStopTimer) {
      clearTimeout(typingStopTimer);
      typingStopTimer = null;
    }
    remove(roomRef(activeRoomCode, `typing/${myId}`)).catch(() => {});
  }
}

function updateTypingBanner() {
  if (!typingEl) return;
  if (!typingOthers.length) {
    typingEl.hidden = true;
    typingEl.textContent = "";
    return;
  }
  const label =
    typingOthers.length === 1
      ? `${typingOthers[0]} is typing…`
      : typingOthers.length === 2
        ? `${typingOthers[0]} & ${typingOthers[1]} are typing…`
        : `${typingOthers.length} players are typing…`;
  typingEl.textContent = label;
  typingEl.hidden = false;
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

  typingEl = el("div", "", "chat-typing");
  typingEl.hidden = true;

  replyBarEl = el("div", null, "chat-reply-bar");
  replyBarEl.hidden = true;
  replyBarTextEl = el("span", "", "chat-reply-preview");
  const cancelReply = el("button", null, "chat-reply-cancel", clearReplyTarget);
  cancelReply.type = "button";
  cancelReply.setAttribute("aria-label", "Cancel reply");
  cancelReply.append(svgIcon(CLOSE_ICON, "ico"));
  replyBarEl.append(replyBarTextEl, cancelReply);

  const reactions = el("div", null, "chat-reactions");
  QUICK_REACTIONS.forEach((txt) => {
    const chip = el("button", txt, "chat-react-chip", () => {
      if (BURST_EMOJIS.includes(txt) && !isLounge) sendBurst(txt);
      sendMessage(txt);
    });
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
    signalTyping(Boolean(draftText.trim()));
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

  drawerEl.append(header, noteEl, listEl, typingEl, replyBarEl, reactions, form);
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
          : "Chat, reply, bluff, and fire live emoji bursts during matches."
      )
    );
    listEl.append(empty);
    return;
  }

  let prevUid = null;
  messages.forEach((m, idx) => {
    if (m.kind === "system") {
      prevUid = "system";
      const pillRow = el("div", null, "chat-sys-row");
      pillRow.append(el("span", m.text, "chat-system-pill"));
      listEl.append(pillRow);
      return;
    }

    const isMe = m.uid === myId;
    const isFirstInGroup = prevUid !== m.uid;
    const nextMsg = messages[idx + 1];
    const isLastInGroup = !nextMsg || nextMsg.kind === "system" || nextMsg.uid !== m.uid;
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

    const bubbleRow = el("div", null, "chat-bubble-row");
    const bubble = el("div", null, "chat-bubble");
    if (m.replyTo && m.replyTo.text) {
      const q = el("div", null, "chat-reply-quote");
      q.append(
        el("strong", m.replyTo.name || "Friend"),
        el("span", m.replyTo.text)
      );
      bubble.append(q);
    }
    bubble.append(el("span", m.text, "chat-bubble-text"));

    const replyBtn = el("button", null, "chat-reply-btn", () => setReplyTarget(m));
    replyBtn.type = "button";
    replyBtn.title = "Reply";
    replyBtn.setAttribute("aria-label", `Reply to ${m.name || "message"}`);
    replyBtn.append(svgIcon(REPLY_ICON, "chat-reply-ico"));

    if (isMe) bubbleRow.append(replyBtn, bubble);
    else bubbleRow.append(bubble, replyBtn);

    col.append(bubbleRow);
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
  signalTyping(false);
  const key = `${String(Date.now()).padStart(14, "0")}_${String(myId || "p").slice(0, 4)}_${Math.random().toString(36).slice(2, 5)}`;
  const payload = {
    uid: myId,
    name: (getNameFn() || "Player").trim().slice(0, 14) || "Player",
    text,
    ts: Date.now(),
    tone: getMyAvatarToneIndex()
  };
  if (replyTarget) {
    payload.replyTo = {
      id: replyTarget.id,
      name: replyTarget.name,
      text: replyTarget.text
    };
  }

  try {
    await set(roomRef(activeRoomCode, `chat/${key}`), payload);
    if (rawText === draftText) {
      draftText = "";
      if (inputEl) inputEl.value = "";
    }
    clearReplyTarget();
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
  typingOthers = [];
  seenIds = new Set();
  seenBurstIds = new Set();
  burstInitialLoaded = false;
  initialLoaded = false;
  unread = 0;
  isOpen = false;
  clearReplyTarget();

  if (!isEmbedded) {
    drawerEl.hidden = true;
    backdropEl.hidden = true;
  }
  syncFabVisibility();
  updateHeader();
  updateBadge();
  updateSendState();
  updateTypingBanner();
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
          kind: m?.kind || "user",
          text: String(m?.text || ""),
          ts: Number(m?.ts || 0),
          tone: typeof m?.tone === "number" ? m.tone : undefined,
          replyTo: m?.replyTo || null
        }))
        .filter((m) => m.text.length > 0)
        .sort((a, b) => a.ts - b.ts || a.id.localeCompare(b.id))
        .slice(-90);

      let newFromOthers = 0;
      next.forEach((m) => {
        if (!seenIds.has(m.id)) {
          seenIds.add(m.id);
          if (initialLoaded && m.kind !== "system" && m.uid !== myId) newFromOthers += 1;
        }
      });
      initialLoaded = true;
      messages = next;

      if (newFromOthers > 0) {
        playSfx("pop");
      }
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

  unsubTyping = onValue(
    roomRef(code, "typing"),
    (snap) => {
      const val = snap.val() || {};
      const cutoff = Date.now() - 5500;
      typingOthers = Object.entries(val)
        .filter(([uid, info]) => uid !== myId && Number(info?.ts || 0) >= cutoff)
        .map(([, info]) => String(info?.name || "Someone"));
      updateTypingBanner();
    },
    () => {}
  );

  if (!isLounge) {
    unsubBursts = onValue(
      roomRef(code, "bursts"),
      (snap) => {
        const val = snap.val() || {};
        const entries = Object.entries(val)
          .filter(([, b]) => b && b.emoji)
          .sort((a, b) => Number(a[1].ts || 0) - Number(b[1].ts || 0));
        if (!burstInitialLoaded) {
          entries.forEach(([id]) => seenBurstIds.add(id));
          burstInitialLoaded = true;
          return;
        }
        const now = Date.now();
        entries.forEach(([id, b]) => {
          if (!seenBurstIds.has(id)) {
            seenBurstIds.add(id);
            if (now - Number(b.ts || 0) < 6000) {
              spawnBurstVisual(String(b.emoji), String(b.name || ""));
            }
          }
        });
      },
      () => {}
    );
  }
}

export function syncChatMeta({ count = 0, note = "" }) {
  playerCount = count;
  metaNote = note;
  updateHeader();
}

export function detachRoomChat({ preserveEmbedded = false } = {}) {
  signalTyping(false);
  if (unsubChat) { unsubChat(); unsubChat = null; }
  if (unsubTyping) { unsubTyping(); unsubTyping = null; }
  if (unsubBursts) { unsubBursts(); unsubBursts = null; }
  activeRoomCode = null;
  isLounge = false;
  chatError = "";
  messages = [];
  typingOthers = [];
  seenIds = new Set();
  seenBurstIds = new Set();
  burstInitialLoaded = false;
  initialLoaded = false;
  unread = 0;
  isOpen = false;
  draftText = "";
  metaNote = "";
  clearReplyTarget();
  if (inputEl) inputEl.value = "";
  if (!preserveEmbedded) {
    unmountEmbeddedChat();
  }
  if (drawerEl && !isEmbedded) drawerEl.hidden = true;
  if (backdropEl && !isEmbedded) backdropEl.hidden = true;
  syncFabVisibility();
  updateTypingBanner();
  updateBadge();
}
