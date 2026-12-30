import { el, shuffle, optionChips, formatClock } from "../utils.js";
import { playSfx } from "../sound.js";
import { recordGamePlay, recordGameResult } from "../stats.js";

const MEM_ART = "./assets/memory_card.svg";
const EMOJI_PAIRS = ["☕", "📊", "🎯", "🚀", "🎧", "🍕", "🏆", "🎲", "👑", "🔥", "💡", "🧩"];

export const meta = {
  id: "memory",
  name: "Memory Match",
  tag: "Solo Brain Break",
  shortDesc: "Flip cute office & party cards to pair every match in as few moves and seconds as possible!",
  cover: MEM_ART,
  minPlayers: 1,
  maxPlayers: 1,
  solo: true,
  accent: "#F69176",
  icon: `<rect x="3" y="4" width="8" height="7" rx="2"/><rect x="13" y="4" width="8" height="7" rx="2"/><rect x="3" y="13" width="8" height="7" rx="2"/><rect x="13" y="13" width="8" height="7" rx="2"/>`,
  rules: [
    "Tap two face-down cards to flip them over.",
    "Find a matching pair to keep them revealed and earn a streak combo!",
    "Clear the whole board in fewer moves for a higher score."
  ],
  defaultOptions: {
    grid: "4x4"
  }
};

let activeCleanup = null;

export function cleanup() {
  if (activeCleanup) {
    activeCleanup();
    activeCleanup = null;
  }
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Board size",
      [
        { value: "4x4", label: "4×4 (8 pairs)" },
        { value: "5x4", label: "5×4 (10 pairs)" }
      ],
      opts.grid || "4x4",
      (v) => onChange({ grid: v })
    )
  );
  return wrap;
}

export function renderSolo(container, rawOpts, onExit) {
  cleanup();
  const opts = { ...meta.defaultOptions, ...(rawOpts || {}) };
  const isWide = opts.grid === "5x4";
  const pairCount = isWide ? 10 : 8;

  let deck = [];
  let flipped = [];
  let moves = 0;
  let matches = 0;
  let combo = 0;
  let locked = false;
  let elapsed = 0;
  let finished = false;
  let timer = null;
  let flipBackTimer = null;

  function setup() {
    if (timer) clearInterval(timer);
    if (flipBackTimer) clearTimeout(flipBackTimer);
    const chosen = shuffle(EMOJI_PAIRS).slice(0, pairCount);
    deck = shuffle([...chosen, ...chosen]).map((icon, id) => ({ id, icon, open: false, done: false }));
    flipped = [];
    moves = 0;
    matches = 0;
    combo = 0;
    locked = false;
    elapsed = 0;
    finished = false;
    timer = setInterval(() => {
      if (finished) return;
      elapsed += 1;
      const c = document.getElementById("mem-clock");
      if (c) c.textContent = formatClock(elapsed);
    }, 1000);
    paint();
  }

  function onTap(idx) {
    if (locked || finished) return;
    const card = deck[idx];
    if (!card || card.open || card.done) return;
    card.open = true;
    flipped.push(idx);
    playSfx("card");
    paint();

    if (flipped.length === 2) {
      moves += 1;
      const [a, b] = flipped;
      if (deck[a].icon === deck[b].icon) {
        deck[a].done = true;
        deck[b].done = true;
        flipped = [];
        matches += 1;
        combo += 1;
        playSfx("pop");
        if (matches === pairCount) {
          finished = true;
          clearInterval(timer);
          const score = Math.max(100, 1200 - moves * 22 - elapsed * 4);
          playSfx("win");
          recordGamePlay("memory");
          recordGameResult("memory", { won: true, score });
        }
        paint();
      } else {
        combo = 0;
        locked = true;
        flipBackTimer = setTimeout(() => {
          deck[a].open = false;
          deck[b].open = false;
          flipped = [];
          locked = false;
          paint();
        }, 680);
      }
    }
  }

  function paint() {
    container.textContent = "";
    const root = el("div", null, "mem-root");
    const top = el("div", null, "mgr-topbar");
    const title = el("div", null, "mgr-brand");
    title.append(
      el("strong", "Memory Match", "mgr-title"),
      el("span", `${pairCount} pairs · Brain Break`, "mgr-sub")
    );
    const back = el("button", "Back to Games", "tb-btn", () => {
      cleanup();
      if (onExit) onExit();
    });
    back.type = "button";
    top.append(title, back);
    root.append(top);

    const hud = el("div", null, "mgr-hud");
    const clock = el("span", formatClock(elapsed), "mgr-hud-item");
    clock.id = "mem-clock";
    hud.append(
      el("span", `Moves: ${moves}`, "mgr-hud-item"),
      el("span", `Pairs: ${matches}/${pairCount}`, "mgr-hud-item gold"),
      clock
    );
    if (combo >= 2) hud.append(el("span", `${combo}x Combo!`, "mgr-hud-item"));
    root.append(hud);

    const grid = el("div", null, "mem-grid" + (isWide ? " wide" : ""));
    deck.forEach((c, idx) => {
      const btn = el(
        "button",
        c.open || c.done ? c.icon : "?",
        "mem-card" + (c.open ? " open" : "") + (c.done ? " done" : ""),
        () => onTap(idx)
      );
      btn.type = "button";
      btn.disabled = c.done;
      grid.append(btn);
    });
    root.append(grid);

    if (finished) {
      const score = Math.max(100, 1200 - moves * 22 - elapsed * 4);
      const card = el("div", null, "surface center-card");
      card.append(
        el("span", "Board Cleared!", "phase-tag"),
        el("h2", `Score: ${score}`),
        el("p", `${moves} moves in ${formatClock(elapsed)}.`, "note center")
      );
      const retry = el("button", "Play Again", "btn go", setup);
      retry.type = "button";
      card.append(retry);
      root.append(card);
    }

    container.append(root);
  }

  activeCleanup = () => {
    if (timer) clearInterval(timer);
    if (flipBackTimer) clearTimeout(flipBackTimer);
  };
  setup();
}
