import { el, shuffle, pickRandom, optionChips } from "../utils.js";
import { playSfx } from "../sound.js";

const IMP_ART = "./assets/spywords_card.svg";

const WORD_PACKS = {
  office: {
    label: "Office",
    words: [
      "Filter Coffee", "Standup Meeting", "Printer", "Whiteboard", "Appraisal",
      "Timesheet", "Spreadsheet", "Projector", "Zoom Call", "Lunch Box",
      "Lanyard", "Stapler", "Deadline", "Conference Room", "Wi-Fi Router",
      "Headphones", "Sticky Note", "Elevator", "Water Cooler", "Bonus"
    ]
  },
  food: {
    label: "Food",
    words: [
      "Biryani", "Masala Dosa", "Samosa", "Pizza", "Ice Cream",
      "Gulab Jamun", "Filter Kaapi", "Idli", "Shawarma", "Noodles",
      "Popcorn", "Pani Puri", "Burger", "Mango", "Chocolate",
      "Parotta", "Momos", "Pancake", "Sambar", "Sandwich"
    ]
  },
  places: {
    label: "Places",
    words: [
      "Airport", "Beach", "Cinema Hall", "Hospital", "Library",
      "Train Station", "Supermarket", "Gym", "Temple", "Zoo",
      "Bus Stop", "Museum", "Cafe", "Hotel", "Stadium",
      "School", "Theme Park", "Bakery", "Metro", "Waterfall"
    ]
  },
  movies: {
    label: "Fun & Life",
    words: [
      "Cricket", "Bicycle", "Umbrella", "Passport", "Alarm Clock",
      "Guitar", "Camera", "Sunglasses", "Backpack", "Rainbow",
      "Headset", "Helmet", "Candle", "Notebook", "Suitcase",
      "Telescope", "Rocket", "Traffic Jam", "Karaoke", "Camping"
    ]
  }
};

export const meta = {
  id: "spywords",
  name: "Imposter",
  tag: "Secret Word Deduction",
  shortDesc: "Everyone gets the secret word except one Imposter! Take turns giving a clue one by one and vote out the fake.",
  cover: IMP_ART,
  minPlayers: 3,
  maxPlayers: 12,
  accent: "#D95944",
  icon: `<circle cx="12" cy="8" r="4"/><path d="M5 20c1.6-4.2 12.4-4.2 14 0"/><path d="M9.5 7.5h5"/><circle cx="19" cy="6" r="2.5" fill="currentColor"/>`,
  rules: [
    "Every Crew member receives the exact same secret word — except the Imposter, who only sees the category hint.",
    "Players take turns one by one giving a single subtle clue (don't make it too obvious, or the Imposter will guess the word!).",
    "After everyone gives their clue(s), vote for who you think is the Imposter.",
    "If an innocent player is voted out, the Imposter wins immediately!",
    "If the Imposter is caught and Last Guess is ON, they get one shot to guess the secret word and steal the win!"
  ],
  defaultOptions: {
    pack: "all",
    clueRounds: 1,
    imposters: 1,
    lastGuess: true,
    customWords: ""
  }
};

let clueDraft = "";
let guessDraft = "";
let roleRevealed = false;
let lastRevealRoundKey = "";

export function cleanup() {
  clueDraft = "";
  guessDraft = "";
}

export function getTurnInfo(room) {
  const imp = room?.imp;
  if (!imp || room.phase !== "clues" || !Array.isArray(imp.order)) return null;
  const uid = imp.order[imp.turnIndex || 0];
  if (!uid) return null;
  return {
    playerId: uid,
    key: `imp:${imp.matchId || 0}:c:${imp.turnIndex || 0}`,
    label: "Your turn to give a clue!"
  };
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Word pack",
      [
        { value: "all", label: "All Mix" },
        { value: "office", label: "Office" },
        { value: "food", label: "Food" },
        { value: "places", label: "Places" },
        { value: "movies", label: "Fun & Life" },
        { value: "custom", label: "Custom Only" }
      ],
      opts.pack || "all",
      (v) => onChange({ pack: v })
    ),
    optionChips(
      "Clue rounds",
      [
        { value: 1, label: "1 round" },
        { value: 2, label: "2 rounds" }
      ],
      Number(opts.clueRounds || 1),
      (v) => onChange({ clueRounds: v })
    ),
    optionChips(
      "Imposters",
      [
        { value: 1, label: "1 Imposter" },
        { value: 2, label: "2 (6+ players)" }
      ],
      Number(opts.imposters || 1),
      (v) => onChange({ imposters: v })
    ),
    optionChips(
      "Caught last guess",
      [
        { value: true, label: "On" },
        { value: false, label: "Off" }
      ],
      opts.lastGuess !== false,
      (v) => onChange({ lastGuess: v })
    )
  );
  const customRow = el("div", null, "opt-row custom-pack-row");
  customRow.append(el("span", "Custom secret words (optional, comma-separated)", "opt-label"));
  const ta = document.createElement("textarea");
  ta.className = "input custom-pack-input";
  ta.rows = 2;
  ta.placeholder = "e.g. Filter Coffee, Appraisal, Goa Trip, Biryani";
  ta.value = opts.customWords || "";
  ta.addEventListener("change", () => onChange({ customWords: ta.value }));
  customRow.append(ta);
  wrap.append(customRow);
  return wrap;
}

function parseCustomWords(raw) {
  return String(raw || "")
    .split(/[,\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2)
    .slice(0, 80)
    .map((word) => ({ word, category: "Custom" }));
}

function pickSecretWord(opts = {}) {
  const custom = parseCustomWords(opts.customWords);
  const pack = opts.pack || "all";
  if (pack === "custom" && custom.length) return pickRandom(custom);

  const builtIn = [];
  if (pack === "all" || !WORD_PACKS[pack]) {
    Object.values(WORD_PACKS).forEach((p) => {
      p.words.forEach((word) => builtIn.push({ word, category: p.label }));
    });
  } else {
    WORD_PACKS[pack].words.forEach((word) => builtIn.push({ word, category: WORD_PACKS[pack].label }));
  }

  const pool = pack === "all" && custom.length ? [...custom, ...builtIn] : builtIn;
  return pickRandom(pool.length ? pool : [{ word: "Coffee", category: "Office" }]);
}

export function normGuess(s) {
  return String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function tallyVotes(votes = {}, playerIds = []) {
  const counts = {};
  playerIds.forEach((id) => { counts[id] = 0; });
  Object.values(votes || {}).forEach((target) => {
    if (target && counts[target] !== undefined) counts[target] += 1;
  });
  let max = 0;
  Object.values(counts).forEach((c) => { if (c > max) max = c; });
  const leaders = max > 0 ? Object.keys(counts).filter((id) => counts[id] === max) : [];
  return { counts, max, leaders };
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Imposter.`);
    return;
  }
  const opts = { ...meta.defaultOptions, ...(room.options || {}) };
  const secret = pickSecretWord(opts);
  const wantTwo = Number(opts.imposters || 1) >= 2 && playerIds.length >= 6;
  const impCount = wantTwo ? 2 : 1;

  const shuffled = shuffle(playerIds);
  const imposters = shuffled.slice(0, impCount);
  const rounds = Number(opts.clueRounds || 1) === 2 ? 2 : 1;

  // Build clue turn order (randomized round order so Imposter isn't always last or first)
  let order = [];
  for (let r = 0; r < rounds; r++) {
    order = order.concat(shuffle(playerIds));
  }

  clueDraft = "";
  guessDraft = "";
  roleRevealed = false;

  ctx.setMsg("");
  ctx.updateRoom({
    phase: "clues",
    winner: null,
    sw: null,
    imp: {
      matchId: Date.now(),
      word: secret.word,
      category: secret.category,
      imposters,
      rounds,
      order,
      turnIndex: 0,
      clues: [], // [{ uid, text, round }]
      votes: {},
      ejected: null,
      lastGuessText: "",
      winnerSide: null, // "crew" | "imposter"
      log: `Clues start! ${ctx.nameOf(order[0])} goes first.`
    }
  });
}

export function playAgain(ctx) {
  cleanup();
  roleRevealed = false;
  ctx.updateRoom({ phase: "lobby", imp: null, sw: null, winner: null, log: "" });
}

function submitClue(ctx, rawText, uid = ctx.my) {
  const imp = ctx.room?.imp;
  if (!imp || ctx.room.phase !== "clues") return;
  if (imp.order[imp.turnIndex] !== uid) return;
  const text = String(rawText || "").trim().slice(0, 48);
  if (!text) return;

  const round = Math.floor(imp.turnIndex / ctx.playerIds.length) + 1;
  const nextClues = [...(imp.clues || []), { uid, text, round }];
  const nextIdx = (imp.turnIndex || 0) + 1;
  clueDraft = "";

  if (nextIdx >= imp.order.length) {
    playSfx("alert");
    ctx.updateRoom({
      phase: "vote",
      "imp/clues": nextClues,
      "imp/turnIndex": nextIdx,
      "imp/votes": {},
      "imp/log": "All clues are in! Discuss and vote for the Imposter."
    });
    if (ctx.postEvent) ctx.postEvent("All clues submitted — time to vote out the Imposter!");
  } else {
    playSfx("pop");
    ctx.updateRoom({
      "imp/clues": nextClues,
      "imp/turnIndex": nextIdx,
      "imp/log": `${ctx.nameOf(uid)} gave a clue. Next up: ${ctx.nameOf(imp.order[nextIdx])}!`
    });
  }
}

export async function skipTurn(ctx) {
  const imp = ctx.room?.imp;
  if (!imp || ctx.room.phase !== "clues") return;
  const uid = imp.order[imp.turnIndex];
  if (!uid) return;
  submitClue(ctx, "(skipped)", uid);
}

function finishVote(ctx, ejectedId) {
  const { room, playerIds, nameOf } = ctx;
  const imp = room.imp || {};
  const imposters = Array.isArray(imp.imposters) ? imp.imposters : [];
  const isCaught = imposters.includes(ejectedId);
  const allowLastGuess = room.options?.lastGuess !== false;

  if (isCaught && allowLastGuess) {
    playSfx("alert");
    ctx.updateRoom({
      phase: "guess",
      "imp/ejected": ejectedId,
      "imp/log": `${nameOf(ejectedId)} IS the Imposter — one last chance to guess the secret word!`
    });
    if (ctx.postEvent) ctx.postEvent(`${nameOf(ejectedId)} was caught! Final word guess…`);
    return;
  }

  const winnerSide = isCaught ? "crew" : "imposter";
  const crewIds = playerIds.filter((id) => !imposters.includes(id));
  const winners = winnerSide === "crew" ? crewIds : imposters;
  const log = isCaught
    ? `${nameOf(ejectedId)} was the Imposter! Crew wins!`
    : `${nameOf(ejectedId)} was innocent! Imposter wins!`;

  playSfx(winnerSide === "crew" ? "win" : "buzz");
  ctx.updateRoom({
    phase: "over",
    winner: winnerSide === "crew" ? "Crew" : "Imposter",
    "imp/ejected": ejectedId,
    "imp/winnerSide": winnerSide,
    "imp/log": log
  });
  if (ctx.postEvent) ctx.postEvent(log);
  if (ctx.recordWin) ctx.recordWin(winners);
}

function submitLastGuess(ctx, rawGuess) {
  const { room, playerIds, nameOf } = ctx;
  const imp = room.imp || {};
  const imposters = Array.isArray(imp.imposters) ? imp.imposters : [];
  const crewIds = playerIds.filter((id) => !imposters.includes(id));
  const guess = String(rawGuess || "").trim().slice(0, 40);
  if (!guess) return;

  const matched = normGuess(guess) === normGuess(imp.word);
  const winnerSide = matched ? "imposter" : "crew";
  const winners = matched ? imposters : crewIds;
  const log = matched
    ? `${nameOf(imp.ejected)} guessed "${guess}" — CORRECT! Imposter steals the win!`
    : `${nameOf(imp.ejected)} guessed "${guess}" — wrong! The word was "${imp.word}". Crew wins!`;

  guessDraft = "";
  playSfx(matched ? "buzz" : "win");
  ctx.updateRoom({
    phase: "over",
    winner: matched ? "Imposter" : "Crew",
    "imp/lastGuessText": guess,
    "imp/winnerSide": winnerSide,
    "imp/log": log
  });
  if (ctx.postEvent) ctx.postEvent(log);
  if (ctx.recordWin) ctx.recordWin(winners);
}

function renderClueBoard(clues, nameOf, my) {
  const board = el("section", null, "surface imp-clue-board");
  const head = el("div", null, "section-row");
  head.append(
    el("h3", "Clues Given", "panel-title"),
    el("span", `${clues.length} clue${clues.length === 1 ? "" : "s"}`, "section-meta")
  );
  board.append(head);

  if (!clues.length) {
    board.append(el("p", "No clues yet — waiting for the first player!", "note"));
    return board;
  }

  const list = el("div", null, "imp-clue-list");
  clues.forEach((c, i) => {
    const row = el("div", null, "imp-clue-row" + (c.uid === my ? " is-me" : ""));
    row.append(
      el("span", String(i + 1), "imp-clue-num"),
      el("strong", nameOf(c.uid), "imp-clue-name"),
      el("span", c.text, "imp-clue-word")
    );
    list.append(row);
  });
  board.append(list);
  return board;
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const imp = room.imp;
  if (!imp) return;

  const roundKey = `${ctx.code}-${imp.matchId || 0}`;
  if (roundKey !== lastRevealRoundKey) {
    lastRevealRoundKey = roundKey;
    roleRevealed = false;
  }

  const imposters = Array.isArray(imp.imposters) ? imp.imposters : [];
  const amImposter = imposters.includes(my);
  const clues = Array.isArray(imp.clues) ? imp.clues : [];
  const votes = imp.votes || {};
  const root = el("div", null, "imp-root");

  // Top phase badge
  const phaseLabel =
    room.phase === "clues"
      ? `Clue Phase · ${(imp.turnIndex || 0) + 1}/${(imp.order || []).length}`
      : room.phase === "vote"
        ? "Voting Phase"
        : room.phase === "guess"
          ? "Imposter Last Guess"
          : "Round Over";
  root.append(
    el("div", null, "imp-top-meta")
  );
  root.firstChild.append(
    el("span", phaseLabel, "phase-tag"),
    el("span", `Category: ${imp.category || "Mix"}`, "imp-cat-pill")
  );

  // Secret Role / Word Card (tap to peek so nobody peeks over your shoulder!)
  if (room.phase !== "over" && !ctx.isSpectator) {
    const roleCard = el(
      "button",
      null,
      "surface imp-role-card" + (roleRevealed ? (amImposter ? " is-imp" : " is-crew") : " is-hidden"),
      () => {
        playSfx("card");
        roleRevealed = !roleRevealed;
        ctx.rerender();
      }
    );
    roleCard.type = "button";
    if (!roleRevealed) {
      roleCard.append(
        el("span", "Tap to peek your secret card", "imp-role-kicker"),
        el("strong", "HIDDEN ROLE", "imp-role-big"),
        el("span", "Keep your screen private from nearby players.", "note center")
      );
    } else if (amImposter) {
      roleCard.append(
        el("span", "YOU ARE THE", "imp-role-kicker"),
        el("strong", "IMPOSTER", "imp-role-big"),
        el("span", `Category hint: ${imp.category} · Blend in without knowing the word! (Tap to hide)`, "imp-role-sub")
      );
    } else {
      roleCard.append(
        el("span", "SECRET WORD (CREW)", "imp-role-kicker"),
        el("strong", imp.word, "imp-role-big"),
        el("span", `Give a subtle clue — don't reveal it to the Imposter! (Tap to hide)`, "imp-role-sub")
      );
    }
    root.append(roleCard);
  }

  if (imp.log) root.append(el("p", imp.log, "note center imp-log"));

  // PHASE 1: CLUES (one by one!)
  if (room.phase === "clues") {
    const curId = imp.order[imp.turnIndex || 0];
    const isMyTurn = curId === my && !ctx.isSpectator;

    if (isMyTurn) {
      const form = el("form", null, "surface imp-clue-form");
      form.append(el("label", "Your turn! Give one clue:", "field-label"));
      const row = el("div", null, "imp-input-row");
      const inp = document.createElement("input");
      inp.className = "input";
      inp.type = "text";
      inp.placeholder = amImposter ? "Blend in with a clever clue…" : "Give a subtle hint (no exact word)…";
      inp.maxLength = 48;
      inp.autocomplete = "off";
      inp.value = clueDraft;
      inp.addEventListener("input", () => { clueDraft = inp.value; });
      const btn = el("button", "Send Clue", "btn go");
      btn.type = "submit";
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        submitClue(ctx, clueDraft, my);
      });
      row.append(inp, btn);
      form.append(row);
      root.append(form);
    } else {
      const wait = el("div", null, "surface imp-wait-card");
      wait.append(
        el("strong", `Waiting for ${nameOf(curId)}'s clue…`),
        el("span", "Read the clues below carefully to spot the fake!", "note")
      );
      root.append(wait);
    }

    root.append(renderClueBoard(clues, nameOf, my));
    container.append(root);
    return;
  }

  // PHASE 2: VOTE
  if (room.phase === "vote") {
    const { counts, leaders } = tallyVotes(votes, playerIds);
    const votedCount = Object.keys(votes).length;
    const myVote = votes[my] || null;
    const allVoted = votedCount >= playerIds.length;

    const voteCard = el("section", null, "surface imp-vote-card");
    const vHead = el("div", null, "section-row");
    vHead.append(
      el("h3", "Vote out the Imposter", "panel-title"),
      el("span", `${votedCount}/${playerIds.length} voted`, "section-meta")
    );
    voteCard.append(vHead);

    const list = el("div", null, "imp-vote-list");
    playerIds.forEach((id) => {
      const canVote = !ctx.isSpectator && id !== my;
      const picked = myVote === id;
      const btn = el("button", null, "imp-vote-btn" + (picked ? " on" : ""), () => {
        if (!canVote) return;
        playSfx("click");
        const nextVotes = { ...votes, [my]: id };
        const nextCount = Object.keys(nextVotes).length;
        ctx.updateRoom({ "imp/votes": nextVotes });
        if (nextCount >= playerIds.length) {
          const { leaders: nextLeaders } = tallyVotes(nextVotes, playerIds);
          if (nextLeaders.length === 1) {
            finishVote({ ...ctx, room: { ...room, imp: { ...imp, votes: nextVotes } } }, nextLeaders[0]);
          } else {
            ctx.updateRoom({ "imp/log": `Tie vote between ${nextLeaders.map(nameOf).join(" & ")}! Host can revote or decide.` });
          }
        }
      });
      btn.type = "button";
      btn.disabled = !canVote;
      btn.append(
        el("span", nameOf(id) + (id === my ? " (You)" : ""), "imp-vote-name"),
        el("span", picked ? "Voted ✓" : counts[id] > 0 ? `${counts[id]} vote${counts[id] === 1 ? "" : "s"}` : "Tap to vote", "badge " + (picked ? "badge-gold" : "badge-soft"))
      );
      list.append(btn);
    });
    voteCard.append(list);

    if (isHost) {
      const hostActs = el("div", null, "share-row imp-host-acts");
      const tallyBtn = el(
        "button",
        allVoted && leaders.length > 1 ? `Eject ${nameOf(leaders[0])}` : "Tally Votes Now",
        "btn go",
        () => {
          if (leaders.length >= 1) finishVote(ctx, leaders[0]);
        }
      );
      tallyBtn.type = "button";
      tallyBtn.disabled = leaders.length === 0;
      const revoteBtn = el("button", "Reset Votes", "btn ghost", () => {
        ctx.updateRoom({ "imp/votes": {}, "imp/log": "Votes reset — vote again!" });
      });
      revoteBtn.type = "button";
      hostActs.append(tallyBtn, revoteBtn);
      voteCard.append(hostActs);
    }

    root.append(voteCard, renderClueBoard(clues, nameOf, my));
    container.append(root);
    return;
  }

  // PHASE 3: IMPOSTER LAST GUESS
  if (room.phase === "guess") {
    const isCaughtMe = imp.ejected === my && !ctx.isSpectator;
    const card = el("section", null, "surface center-card imp-guess-card");
    card.append(
      el("span", "Caught!", "phase-tag"),
      el("h2", `${nameOf(imp.ejected)} IS the Imposter!`),
      el("p", `Category: ${imp.category}. Guess the exact secret word to steal the win!`, "note center")
    );
    if (isCaughtMe) {
      const form = el("form", null, "imp-input-row imp-guess-form");
      const inp = document.createElement("input");
      inp.className = "input";
      inp.type = "text";
      inp.placeholder = "Enter the secret word…";
      inp.maxLength = 40;
      inp.value = guessDraft;
      inp.addEventListener("input", () => { guessDraft = inp.value; });
      const go = el("button", "Lock Guess", "btn go");
      go.type = "submit";
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        submitLastGuess(ctx, guessDraft);
      });
      form.append(inp, go);
      card.append(form);
    } else {
      card.append(el("p", `Waiting for ${nameOf(imp.ejected)} to guess the secret word…`, "note center"));
      if (isHost) {
        const skipGuess = el("button", "Skip Guess (Crew Wins)", "btn ghost", () => submitLastGuess(ctx, "__wrong__"));
        skipGuess.type = "button";
        card.append(skipGuess);
      }
    }
    root.append(card, renderClueBoard(clues, nameOf, my));
    container.append(root);
    return;
  }

  // PHASE 4: GAME OVER REVEAL
  const crewWon = imp.winnerSide === "crew";
  const overCard = el("section", null, "surface center-card imp-over-card");
  overCard.append(
    el("span", crewWon ? "Crew Victory" : "Imposter Victory", "phase-tag"),
    el("h2", crewWon ? "Crew Wins! 🎉" : "Imposter Wins! 🕵️"),
    el("div", null, "imp-reveal-word-box")
  );
  overCard.lastChild.append(
    el("span", `Secret Word · ${imp.category}`, "imp-role-kicker"),
    el("strong", imp.word, "imp-role-big")
  );
  overCard.append(
    el("p", `Imposter${imposters.length > 1 ? "s" : ""}: ${imposters.map(nameOf).join(", ")}`, "imp-imp-line")
  );
  if (imp.lastGuessText && imp.lastGuessText !== "__wrong__") {
    overCard.append(el("p", `Last guess: "${imp.lastGuessText}"`, "note center"));
  }
  if (isHost) {
    const again = el("button", "Play Again", "btn go", () => playAgain(ctx));
    again.type = "button";
    overCard.append(again);
  }
  root.append(overCard, renderClueBoard(clues, nameOf, my));
  container.append(root);
}
