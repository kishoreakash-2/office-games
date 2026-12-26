import { el, imgEl, shuffle, playerPicker, optionChips, leaderboard } from "../utils.js";

const CHIT_BACK_ART = "./assets/raja_chit_back.jpg";
const CHIT_ART = {
  Raja: "./assets/raja_chit.jpg",
  Rani: "./assets/rani_chit.jpg",
  Police: "./assets/police_chit.jpg",
  Thirudan: "./assets/thirudan_chit.jpg"
};

export const meta = {
  id: "rajarani",
  name: "Raja Rani",
  tag: "Classic Tamil Chit Game",
  shortDesc: "Raja, Rani, Police & Thirudan. Hide your chit, bluff your friends, catch the thief!",
  cover: "./assets/raja_chit.jpg",
  minPlayers: 4,
  maxPlayers: 10,
  accent: "#d4a24c",
  icon: `<path d="M4 17L2 8l5 3.5L12 5l5 6.5L22 8l-2 9H4Z"/><path d="M5 20h14"/>`,
  rules: [
    "Each round deals secret chits: Raja (1000), Rani (800), Police (500), Thirudan (0), plus extra royal court roles for 5–10 players.",
    "The Raja is announced and the Police steps forward.",
    "Police must spot the Thirudan among the unrevealed players!",
    "Right guess: Police keeps 500 pts. Wrong guess: Thirudan steals the 500 pts.",
    "Highest total score after all rounds is crowned the champion!"
  ],
  defaultOptions: {
    totalRounds: 5,
    revealRani: "no"
  }
};

const ROLE_DEFS = [
  { id: "Raja", label: "Raja", gloss: "King", pts: 1000, tone: "gold" },
  { id: "Rani", label: "Rani", gloss: "Queen", pts: 800, tone: "gold" },
  { id: "Police", label: "Police", gloss: "Inspector", pts: 500, tone: "good" },
  { id: "Thirudan", label: "Thirudan", gloss: "Thief", pts: 0, tone: "danger" },
  { id: "Mandhiri", label: "Mandhiri", gloss: "Minister", pts: 700, tone: "muted" },
  { id: "Sipahi", label: "Sipahi", gloss: "Soldier", pts: 400, tone: "muted" },
  { id: "Vanigan", label: "Vanigan", gloss: "Merchant", pts: 300, tone: "muted" },
  { id: "Otran", label: "Otran", gloss: "Scout", pts: 200, tone: "muted" },
  { id: "Pulavar", label: "Pulavar", gloss: "Poet", pts: 150, tone: "muted" },
  { id: "Kudimagan", label: "Kudimagan", gloss: "Citizen", pts: 100, tone: "muted" }
];

const ROLE_MAP = Object.fromEntries(ROLE_DEFS.map((r) => [r.id, r]));

// Track local chit flip state per round so friends sitting close can't peek
let chitOpenKey = null;
let pendingSuspect = null;

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Rounds",
      [3, 5, 7].map((n) => ({ value: n, label: `${n} rounds` })),
      Number(opts.totalRounds || 5),
      (v) => onChange({ totalRounds: v })
    ),
    optionChips(
      "Rani visibility (5+ players)",
      [
        { value: "no", label: "Keep secret" },
        { value: "yes", label: "Announce" }
      ],
      opts.revealRani || "no",
      (v) => onChange({ revealRani: v })
    )
  );
  return wrap;
}

function dealRound(playerIds) {
  const pool = ROLE_DEFS.slice(0, playerIds.length).map((r) => r.id);
  const shuffled = shuffle(pool);
  const roles = {};
  playerIds.forEach((id, i) => {
    roles[id] = shuffled[i];
  });
  return roles;
}

export function start(ctx) {
  const { playerIds } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Raja Rani.`);
    return;
  }
  if (playerIds.length > meta.maxPlayers) {
    ctx.setMsg(`Raja Rani supports up to ${meta.maxPlayers} players.`);
    return;
  }
  const scores = {};
  playerIds.forEach((id) => (scores[id] = 0));

  ctx.setMsg("");
  ctx.updateRoom({
    phase: "chit",
    round: 1,
    roles: dealRound(playerIds),
    scores,
    rr: {
      matchId: Date.now(),
      policeRevealed: false,
      guess: null,
      roundPts: null,
      caught: null
    },
    winner: null,
    log: ""
  });
}

function makeGuess(ctx, suspectId) {
  const { room, playerIds, nameOf } = ctx;
  const roles = room.roles || {};
  const scores = { ...(room.scores || {}) };
  const policeId = playerIds.find((i) => roles[i] === "Police");
  const thiefId = playerIds.find((i) => roles[i] === "Thirudan");
  const caught = suspectId === thiefId;

  const roundPts = {};
  playerIds.forEach((id) => {
    const r = roles[id];
    let pts = ROLE_MAP[r]?.pts ?? 0;
    if (r === "Police") pts = caught ? 500 : 0;
    if (r === "Thirudan") pts = caught ? 0 : 500;
    roundPts[id] = pts;
    scores[id] = (scores[id] || 0) + pts;
  });

  const log = caught
    ? `${nameOf(policeId)} caught the Thirudan (${nameOf(thiefId)})!`
    : `${nameOf(policeId)} accused ${nameOf(suspectId)}… wrong! ${nameOf(thiefId)} escaped with 500 pts!`;

  ctx.updateRoom({
    phase: "reveal",
    scores,
    rr: {
      matchId: room.rr?.matchId || 0,
      policeRevealed: true,
      guess: suspectId,
      roundPts,
      caught
    },
    log
  });
}

function nextRound(ctx) {
  const { room, playerIds } = ctx;
  const totalRounds = Number(room.options?.totalRounds || 5);
  const currentRound = room.round || 1;
  if (currentRound >= totalRounds) {
    const scores = room.scores || {};
    const topScore = Math.max(...playerIds.map((i) => scores[i] || 0));
    const winners = playerIds.filter((i) => (scores[i] || 0) === topScore);
    ctx.updateRoom({
      phase: "over",
      winner: winners.map(ctx.nameOf).join(" & ")
    });
    return;
  }
  pendingSuspect = null;
  ctx.updateRoom({
    phase: "chit",
    round: currentRound + 1,
    roles: dealRound(playerIds),
    rr: {
      matchId: room.rr?.matchId || 0,
      policeRevealed: false,
      guess: null,
      roundPts: null,
      caught: null
    },
    log: ""
  });
}

export function playAgain(ctx) {
  chitOpenKey = null;
  pendingSuspect = null;
  ctx.updateRoom({
    phase: "lobby",
    roles: null,
    scores: null,
    rr: null,
    winner: null,
    round: null,
    log: ""
  });
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const roles = room.roles || {};
  const myRoleId = roles[my];
  const myRole = ROLE_MAP[myRoleId] || { label: myRoleId, gloss: "", pts: 0, tone: "muted" };
  const rr = room.rr || {};
  const scores = room.scores || {};
  const totalRounds = Number(room.options?.totalRounds || 5);
  const roundNum = room.round || 1;
  const rajaId = playerIds.find((i) => roles[i] === "Raja");
  const raniId = playerIds.find((i) => roles[i] === "Rani");
  const policeId = playerIds.find((i) => roles[i] === "Police");
  // Never reveal Rani when only 4 players, otherwise Police only has 1 choice!
  const showRani = playerIds.length >= 5 && (room.options?.revealRani || "no") === "yes";

  const key = `${ctx.code}-${rr.matchId || 0}-${roundNum}`;
  const isOpen = chitOpenKey === key;

  if (room.phase === "chit" || room.phase === "catch") {
    container.append(
      el("div", `Round ${roundNum} of ${totalRounds}`, "phase-tag"),
      el("h2", room.phase === "chit" ? "Open your chit!" : "Catch the Thirudan!")
    );

    // Public court strip
    const court = el("div", null, "court-strip");
    const addCourt = (label, name, tone) => {
      const cell = el("div", null, `court-cell ${tone || ""}`);
      cell.append(el("span", label, "court-role"), el("strong", name, "court-name"));
      court.append(cell);
    };
    addCourt("Raja", rajaId ? nameOf(rajaId) : "?", "gold");
    if (showRani) addCourt("Rani", raniId ? nameOf(raniId) : "?", "gold");
    addCourt("Police", rr.policeRevealed && policeId ? nameOf(policeId) : "Hidden", rr.policeRevealed ? "good" : "");
    container.append(court);

    // Secret flip chit flashcard
    const chit = el(
      "button",
      null,
      "chit-card chit-illustrated" + (isOpen ? ` open tone-${myRole.tone}` : ""),
      () => {
        chitOpenKey = isOpen ? null : key;
        ctx.rerender();
      }
    );
    chit.type = "button";
    const artWrap = el("div", null, "chit-art-wrap");
    if (!isOpen) {
      artWrap.append(imgEl(CHIT_BACK_ART, "Sealed secret chit", "chit-art-img"));
      const txtCol = el("div", null, "chit-info");
      txtCol.append(
        el("span", "SECRET CHIT", "chit-kicker"),
        el("strong", "Tap to peek your role", "chit-hidden"),
        el("span", "Tap again to fold it back before anyone looks", "chit-sub")
      );
      chit.append(artWrap, txtCol);
    } else {
      artWrap.append(imgEl(CHIT_ART[myRoleId] || CHIT_BACK_ART, `${myRole.label} chit`, "chit-art-img"));
      const txtCol = el("div", null, "chit-info");
      txtCol.append(
        el("span", myRole.gloss ? `${myRole.gloss} · ${myRole.pts} pts` : `${myRole.pts} pts`, "chit-kicker"),
        el("strong", myRole.label, "chit-role"),
        el(
          "span",
          myRoleId === "Police"
            ? "Spot the Thirudan to keep your 500 pts!"
            : myRoleId === "Thirudan"
              ? "Stay cool and blend in to steal 500 pts!"
              : "Tap to fold chit",
          "chit-sub"
        )
      );
      chit.append(artWrap, txtCol);
    }
    container.append(chit);

    if (room.phase === "chit") {
      if (myRoleId === "Police") {
        const stepBtn = el("button", "Step forward as Police!", "btn go", () => {
          ctx.updateRoom({ phase: "catch", "rr/policeRevealed": true });
        });
        stepBtn.type = "button";
        container.append(stepBtn);
      } else {
        container.append(el("p", "Waiting for the Police to step forward…", "note center"));
      }
      if (isHost && myRoleId !== "Police") {
        const hostBar = el("div", null, "host-bar");
        hostBar.append(
          el("button", "Call the Police (reveal)", "btn ghost", () => {
            ctx.updateRoom({ phase: "catch", "rr/policeRevealed": true });
          })
        );
        container.append(hostBar);
      }
      return;
    }

    // Catch phase
    const suspects = playerIds.filter((id) => {
      if (id === rajaId || id === policeId) return false;
      if (showRani && id === raniId) return false;
      return true;
    });

    if (my === policeId) {
      const hasPending = Boolean(suspects.includes(pendingSuspect));
      if (!hasPending) pendingSuspect = null;
      container.append(el("p", "Select who you think is the Thirudan, then confirm:", "note"));
      if (playerIds.length === 4 && (room.options?.revealRani || "no") === "yes") {
        container.append(el("p", "With 4 players, Rani stays hidden so you always choose between 2 suspects.", "note"));
      }
      container.append(
        playerPicker(
          suspects,
          pendingSuspect,
          nameOf,
          (targetId) => {
            pendingSuspect = pendingSuspect === targetId ? null : targetId;
            ctx.rerender();
          },
          (id) => (pendingSuspect === id ? "Selected" : "Pick")
        )
      );
      if (pendingSuspect) {
        const confirmWrap = el("div", null, "confirm-bar");
        const confirmBtn = el("button", `Accuse ${nameOf(pendingSuspect)} as Thirudan`, "btn go", () => {
          const picked = pendingSuspect;
          pendingSuspect = null;
          makeGuess(ctx, picked);
        });
        confirmBtn.type = "button";
        confirmWrap.append(confirmBtn);
        container.append(confirmWrap);
      }
    } else {
      container.append(
        el("p", `Waiting for ${nameOf(policeId)} to point at the Thirudan…`, "note center")
      );
      const waitList = el("div", null, "suspect-pills");
      suspects.forEach((id) => waitList.append(el("span", nameOf(id), "suspect-pill")));
      container.append(waitList);
    }
    return;
  }

  if (room.phase === "reveal") {
    const caught = Boolean(rr.caught);
    container.append(
      el("div", `Round ${roundNum} of ${totalRounds}`, "phase-tag"),
      el("h2", caught ? "Thirudan caught!" : "Thirudan escaped!"),
      el("p", room.log, "callout " + (caught ? "callout-good" : "callout-danger"))
    );

    const list = el("div", null, "reveal-list");
    const roundPts = rr.roundPts || {};
    playerIds
      .slice()
      .sort((a, b) => (roundPts[b] || 0) - (roundPts[a] || 0))
      .forEach((id) => {
        const def = ROLE_MAP[roles[id]] || { label: roles[id], tone: "muted" };
        const pts = roundPts[id] ?? 0;
        const row = el("div", null, "reveal-row");
        const left = el("div", null, "reveal-left");
        left.append(
          imgEl(CHIT_ART[roles[id]] || CHIT_BACK_ART, def.label, "role-thumb"),
          el("span", nameOf(id), "reveal-name"),
          el("span", def.label, `badge badge-${def.tone === "muted" ? "soft" : def.tone}`)
        );
        row.append(left, el("span", `+${pts}`, "reveal-pts"));
        list.append(row);
      });
    container.append(list);

    container.append(el("h3", "Standings", "section-head"), leaderboard(playerIds, scores, nameOf, [my]));

    if (isHost) {
      const label = roundNum >= totalRounds ? "See final winner" : `Next round (${roundNum + 1}/${totalRounds})`;
      const btn = el("button", label, "btn go", () => nextRound(ctx));
      btn.type = "button";
      container.append(btn);
    } else {
      container.append(el("p", "Waiting for host to deal the next round…", "note center"));
    }
    return;
  }

  // Over
  container.append(
    el("div", "Final Results", "phase-tag"),
    el("h2", `${room.winner} wins!`),
    leaderboard(playerIds, scores, nameOf, [my])
  );
  if (isHost) {
    const btn = el("button", "Back to lobby", "btn go", () => playAgain(ctx));
    btn.type = "button";
    container.append(btn);
  } else {
    container.append(el("p", "Waiting for the host to start again…", "note center"));
  }
}
