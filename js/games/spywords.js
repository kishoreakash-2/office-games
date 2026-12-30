import { el, shuffle, optionChips } from "../utils.js";
import { playSfx } from "../sound.js";

const SW_ART = "./assets/spywords_card.svg";

const WORD_BANK = [
  "COFFEE", "LAPTOP", "BUDGET", "DEADLINE", "CABIN", "PRINTER", "SERVER", "INVOICE",
  "MEETING", "BADGE", "ROCKET", "ISLAND", "BRIDGE", "COMPASS", "CASTLE", "DRAGON",
  "SHADOW", "MIRROR", "TICKET", "MARKET", "PLANET", "SIGNAL", "ANCHOR", "HARBOR",
  "FOREST", "CANDLE", "SILVER", "COPPER", "PYTHON", "MARBLE", "TEMPLE", "DESERT",
  "TUNNEL", "CAMERA", "RIBBON", "JACKET", "BOTTLE", "BUTTON", "PEPPER", "MANGO",
  "COCONUT", "CRICKET", "CINEMA", "SUBWAY", "STATION", "GARDEN", "NEEDLE", "MAGNET",
  "PILLOW", "WINDOW", "PENCIL", "FOLDER", "SHIELD", "CROWN", "FEATHER", "ORBIT",
  "SPARROW", "WHISTLE", "LANTERN", "VAULT", "KEYPAD", "ARCHIVE", "CLIENT", "BONUS"
];

export const meta = {
  id: "spywords",
  name: "Spy Words",
  tag: "Team Clue Deduction",
  shortDesc: "Coral vs Navy teams! Spymasters drop one-word clues to guide operatives to their secret cards while dodging the Assassin.",
  cover: SW_ART,
  minPlayers: 2,
  maxPlayers: 10,
  accent: "#223E5B",
  icon: `<rect x="3" y="5" width="8" height="6" rx="1"/><rect x="13" y="5" width="8" height="6" rx="1"/><rect x="3" y="13" width="8" height="6" rx="1"/><rect x="13" y="13" width="8" height="6" rx="1"/>`,
  rules: [
    "Players split into Coral and Navy teams with 1 Spymaster each (toggle Spymaster view in small groups!).",
    "On your team's turn, Spymaster gives a 1-word clue + count (e.g. OFFICE 2).",
    "Operatives tap matching word cards: your team card lets you keep guessing; Neutral or Opponent ends the turn; Assassin loses instantly!",
    "First team to reveal all their secret cards wins."
  ],
  defaultOptions: {
    firstTeam: "coral"
  }
};

let clueDraft = "";
let countDraft = 2;

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Starts first",
      [
        { value: "coral", label: "Coral Team (9)" },
        { value: "navy", label: "Navy Team (9)" }
      ],
      opts.firstTeam || "coral",
      (v) => onChange({ firstTeam: v })
    )
  );
  return wrap;
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg("Need at least 2 players for Spy Words.");
    return;
  }
  const first = room.options?.firstTeam === "navy" ? "navy" : "coral";
  const second = first === "coral" ? "navy" : "coral";
  const words = shuffle(WORD_BANK).slice(0, 25);
  const roles = shuffle([
    ...Array(9).fill(first),
    ...Array(8).fill(second),
    ...Array(7).fill("neutral"),
    "assassin"
  ]);
  const cards = words.map((w, i) => ({ w, role: roles[i], open: false }));

  const shuffledPlayers = shuffle(playerIds);
  const teams = {};
  const masters = { coral: shuffledPlayers[0], navy: shuffledPlayers[1] || shuffledPlayers[0] };
  shuffledPlayers.forEach((id, idx) => {
    teams[id] = idx % 2 === 0 ? "coral" : "navy";
  });
  clueDraft = "";
  countDraft = 2;

  ctx.updateRoom({
    phase: "play",
    winner: null,
    sw: {
      cards,
      teams,
      masters,
      turnTeam: first,
      clue: null,
      guessesLeft: 0,
      winnerTeam: null,
      log: `${first.toUpperCase()} team starts — Spymaster, send your clue!`
    }
  });
}

export function playAgain(ctx) {
  clueDraft = "";
  ctx.updateRoom({ phase: "lobby", sw: null, winner: null, log: "" });
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const sw = room.sw;
  if (!sw) return;

  const myTeam = sw.teams?.[my] || "coral";
  const isMaster = sw.masters?.coral === my || sw.masters?.navy === my;
  const isMyTeamMaster = sw.masters?.[sw.turnTeam] === my;
  const isOperativeTurn = !sw.winnerTeam && sw.clue && sw.turnTeam === myTeam && !isMyTeamMaster && !ctx.isSpectator;
  const canTapCard = !sw.winnerTeam && sw.clue && !ctx.isSpectator && (isOperativeTurn || (playerIds.length === 2 && sw.turnTeam === myTeam && !isMyTeamMaster));

  const cards = sw.cards || [];
  const coralLeft = cards.filter((c) => c.role === "coral" && !c.open).length;
  const navyLeft = cards.filter((c) => c.role === "navy" && !c.open).length;

  const root = el("div", null, "sw-root");

  const scoreboard = el("div", null, "sw-scorebar");
  scoreboard.append(
    el("span", `Coral: ${coralLeft}`, "sw-team-pill coral" + (sw.turnTeam === "coral" && !sw.winnerTeam ? " active" : "")),
    el("span", sw.winnerTeam ? `${sw.winnerTeam.toUpperCase()} WINS` : `${sw.turnTeam.toUpperCase()}'s turn`, "sw-turn-badge"),
    el("span", `Navy: ${navyLeft}`, "sw-team-pill navy" + (sw.turnTeam === "navy" && !sw.winnerTeam ? " active" : ""))
  );
  root.append(scoreboard);

  if (sw.clue && !sw.winnerTeam) {
    root.append(
      el("div", `Clue: "${sw.clue.word}" · ${sw.clue.count} (${sw.guessesLeft} left)`, "sw-clue-banner")
    );
  }
  if (sw.log) root.append(el("p", sw.log, "note center"));

  // Spymaster Clue Form
  if (!sw.winnerTeam && !sw.clue && isMyTeamMaster && !ctx.isSpectator) {
    const form = el("form", null, "surface sw-clue-form");
    const inp = document.createElement("input");
    inp.className = "input";
    inp.type = "text";
    inp.placeholder = "One-word clue…";
    inp.maxLength = 18;
    inp.value = clueDraft;
    inp.addEventListener("input", () => { clueDraft = inp.value; });
    const sel = document.createElement("select");
    sel.className = "select sw-count-sel";
    [1, 2, 3, 4, 5].forEach((n) => {
      const o = document.createElement("option");
      o.value = String(n);
      o.textContent = String(n);
      if (n === countDraft) o.selected = true;
      sel.append(o);
    });
    sel.addEventListener("change", () => { countDraft = Number(sel.value); });
    const go = el("button", "Send Clue", "btn go");
    go.type = "submit";
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const w = clueDraft.trim().split(/\s+/)[0];
      if (!w) return;
      playSfx("turn");
      clueDraft = "";
      ctx.updateRoom({
        "sw/clue": { word: w.toUpperCase(), count: countDraft },
        "sw/guessesLeft": countDraft + 1,
        "sw/log": `${nameOf(my)} gave clue "${w.toUpperCase()}" (${countDraft})`
      });
    });
    form.append(inp, sel, go);
    root.append(form);
  }

  // 5x5 Word Grid
  const grid = el("div", null, "sw-grid");
  cards.forEach((card, idx) => {
    const showSecret = card.open || Boolean(sw.winnerTeam) || isMaster;
    const cls =
      "sw-card" +
      (card.open ? " is-open" : "") +
      (showSecret ? ` role-${card.role}` : "") +
      (isMaster && !card.open ? " spymaster-hint" : "");
    const btn = el("button", card.w, cls, () => {
      if (card.open || !canTapCard) return;
      const nextCards = cards.map((c, i) => (i === idx ? { ...c, open: true } : c));
      const cLeft = nextCards.filter((c) => c.role === "coral" && !c.open).length;
      const nLeft = nextCards.filter((c) => c.role === "navy" && !c.open).length;
      let winnerTeam = null;
      let nextTurn = sw.turnTeam;
      let nextClue = sw.clue;
      let nextLeft = Math.max(0, (sw.guessesLeft || 1) - 1);
      let log = `${nameOf(my)} tapped ${card.w} (${card.role.toUpperCase()}).`;

      if (card.role === "assassin") {
        winnerTeam = sw.turnTeam === "coral" ? "navy" : "coral";
        log = `☠ ${card.w} was the ASSASSIN! ${winnerTeam.toUpperCase()} team wins!`;
        playSfx("buzz");
      } else if (cLeft === 0) {
        winnerTeam = "coral";
        log = "Coral team found every agent and wins!";
        playSfx("win");
      } else if (nLeft === 0) {
        winnerTeam = "navy";
        log = "Navy team found every agent and wins!";
        playSfx("win");
      } else if (card.role !== sw.turnTeam || nextLeft <= 0) {
        nextTurn = sw.turnTeam === "coral" ? "navy" : "coral";
        nextClue = null;
        nextLeft = 0;
        playSfx("alert");
      } else {
        playSfx("pop");
      }

      ctx.updateRoom({
        phase: winnerTeam ? "over" : "play",
        winner: winnerTeam ? `${winnerTeam.toUpperCase()} Team` : null,
        "sw/cards": nextCards,
        "sw/turnTeam": nextTurn,
        "sw/clue": nextClue,
        "sw/guessesLeft": nextLeft,
        "sw/winnerTeam": winnerTeam,
        "sw/log": log
      });
      if (winnerTeam && ctx.postEvent) {
        ctx.postEvent(`${winnerTeam.toUpperCase()} team won Spy Words! 🕵️`);
        const winIds = playerIds.filter((id) => sw.teams?.[id] === winnerTeam);
        if (ctx.recordWin) ctx.recordWin(winIds);
      }
    });
    btn.type = "button";
    btn.disabled = card.open || !canTapCard;
    grid.append(btn);
  });
  root.append(grid);

  // Team roster strip & End Guessing button
  const metaRow = el("div", null, "sw-meta-row");
  if (!sw.winnerTeam && sw.clue && canTapCard) {
    const stopBtn = el("button", "Stop Guessing / End Turn", "btn ghost", () => {
      const nextTurn = sw.turnTeam === "coral" ? "navy" : "coral";
      ctx.updateRoom({
        "sw/turnTeam": nextTurn,
        "sw/clue": null,
        "sw/guessesLeft": 0,
        "sw/log": `${nameOf(my)} ended turn. ${nextTurn.toUpperCase()} Spymaster is up!`
      });
    });
    stopBtn.type = "button";
    metaRow.append(stopBtn);
  }
  if (sw.winnerTeam && isHost) {
    const again = el("button", "Play Again", "btn go", () => playAgain(ctx));
    again.type = "button";
    metaRow.append(again);
  }
  root.append(metaRow);

  const infoCard = el("div", null, "surface sw-roster");
  infoCard.append(
    el("span", `You are on ${myTeam.toUpperCase()} Team${isMaster ? " · SPYMASTER (you see the key!)" : " · Operative"}`, "note center")
  );
  root.append(infoCard);

  container.append(root);
}
