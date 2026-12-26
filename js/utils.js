export const $ = (id) => document.getElementById(id);

export function el(tag, text, cls, onClick) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (cls) node.className = cls;
  if (onClick) node.addEventListener("click", onClick);
  return node;
}

export function imgEl(src, alt = "", cls = "") {
  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  img.decoding = "async";
  if (cls) img.className = cls;
  return img;
}

export function svgIcon(pathData, className = "ico") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.9");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  if (className) svg.setAttribute("class", className);
  svg.innerHTML = pathData;
  return svg;
}

export function shuffle(arr) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function makeRoomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export function storageGet(key, fallback = "") {
  try {
    const val = localStorage.getItem(key);
    return val == null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function storageSet(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch {
    // ignore storage errors in private mode
  }
}

export function getPlayerId() {
  let id = storageGet("mafiaId", "");
  if (!id) {
    id = "p" + Math.random().toString(36).slice(2, 10);
    storageSet("mafiaId", id);
  }
  return id;
}

export function formatClock(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export async function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fall through to textarea fallback
    }
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function playerPicker(ids, selectedId, nameOf, onPick, extraLabel) {
  const wrap = el("div", null, "picker-list");
  ids.forEach((id) => {
    const btn = el("button", null, "pick-btn" + (selectedId === id ? " on" : ""), () => onPick(id));
    btn.type = "button";
    btn.append(el("span", nameOf(id), "pick-name"));
    const extra = extraLabel ? extraLabel(id) : "";
    if (extra) btn.append(el("span", extra, "pick-meta"));
    wrap.append(btn);
  });
  return wrap;
}

export function optionChips(label, choices, currentValue, onChange) {
  const row = el("div", null, "opt-row");
  row.append(el("span", label, "opt-label"));
  const group = el("div", null, "chip-group");
  choices.forEach((choice) => {
    const isObj = typeof choice === "object" && choice !== null;
    const val = isObj ? choice.value : choice;
    const text = isObj ? choice.label : String(choice);
    const btn = el("button", text, "chip" + (currentValue === val ? " on" : ""), () => onChange(val));
    btn.type = "button";
    btn.setAttribute("aria-pressed", currentValue === val ? "true" : "false");
    group.append(btn);
  });
  row.append(group);
  return row;
}

export function leaderboard(playerIds, scores, nameOf, highlightIds = []) {
  const sorted = playerIds
    .slice()
    .sort((a, b) => (scores[b] || 0) - (scores[a] || 0));
  const list = el("div", null, "leaderboard");
  sorted.forEach((id, idx) => {
    const row = el("div", null, "lb-row" + (idx === 0 && (scores[id] || 0) > 0 ? " lead" : "") + (highlightIds.includes(id) ? " me" : ""));
    row.append(
      el("span", String(idx + 1), "lb-rank"),
      el("span", nameOf(id), "lb-name"),
      el("span", `${scores[id] || 0} pts`, "lb-score")
    );
    list.append(row);
  });
  return list;
}

export function sanitizeFirebaseObj(obj) {
  if (obj === undefined) return null;
  if (obj === null || typeof obj !== "object") return obj;
  if (Array.isArray(obj)) return obj.map(sanitizeFirebaseObj);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = v === undefined ? null : sanitizeFirebaseObj(v);
  }
  return out;
}
