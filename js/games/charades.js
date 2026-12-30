import { el, imgEl, shuffle, pickRandom, playerPicker, optionChips, leaderboard, formatClock } from "../utils.js";

const CLAPPER_ART = "./assets/charades_clapper.jpg";

export const meta = {
  id: "charades",
  name: "Dumb Charades",
  tag: "Kollywood Edition",
  shortDesc: "Act out iconic Tamil movies without speaking before the clock runs out!",
  cover: CLAPPER_ART,
  minPlayers: 3,
  maxPlayers: 15,
  accent: "#d96b38",
  icon: `<rect x="3" y="6" width="18" height="14" rx="2"/><path d="M3 10h18"/><path d="M7 6l2 4M12 6l2 4M17 6l2 4"/>`,
  rules: [
    "Players take turns acting out a secret Tamil movie — no talking, no lip-syncing!",
    "Tap Reveal Movie when ready to start the timer.",
    "Everyone else shouts guesses out loud using the word count clue.",
    "When someone guesses right, both the Actor and Guesser earn +10 pts!"
  ],
  defaultOptions: {
    era: "all",
    turnSec: 90,
    roundsPerPlayer: 1,
    customWords: ""
  }
};

const MOVIES = [
  // Classic 80s-2000s
  { title: "Baashha", year: 1995, genre: "Action", era: "classic" },
  { title: "Nayagan", year: 1987, genre: "Crime Drama", era: "classic" },
  { title: "Padayappa", year: 1999, genre: "Drama", era: "classic" },
  { title: "Muthu", year: 1995, genre: "Drama", era: "classic" },
  { title: "Thalapathi", year: 1991, genre: "Action Drama", era: "classic" },
  { title: "Anniyan", year: 2005, genre: "Thriller", era: "classic" },
  { title: "Ghilli", year: 2004, genre: "Action", era: "classic" },
  { title: "Sivaji", year: 2007, genre: "Action Drama", era: "classic" },
  { title: "Mudhalvan", year: 1999, genre: "Political Thriller", era: "classic" },
  { title: "Indian", year: 1996, genre: "Vigilante", era: "classic" },
  { title: "Gentleman", year: 1993, genre: "Action", era: "classic" },
  { title: "Alaipayuthey", year: 2000, genre: "Romance", era: "classic" },
  { title: "Minnale", year: 2001, genre: "Romance", era: "classic" },
  { title: "Kandukondain Kandukondain", year: 2000, genre: "Romance Drama", era: "classic" },
  { title: "Kaakha Kaakha", year: 2003, genre: "Cop Action", era: "classic" },
  { title: "Vettaiyaadu Vilaiyaadu", year: 2006, genre: "Crime Thriller", era: "classic" },
  { title: "Saamy", year: 2003, genre: "Action", era: "classic" },
  { title: "Dhool", year: 2003, genre: "Action", era: "classic" },
  { title: "Pokkiri", year: 2007, genre: "Action", era: "classic" },
  { title: "Run", year: 2002, genre: "Action Romance", era: "classic" },
  { title: "Vaaranam Aayiram", year: 2008, genre: "Drama", era: "classic" },
  { title: "Billa", year: 2007, genre: "Action Thriller", era: "classic" },
  { title: "Ayan", year: 2009, genre: "Action", era: "classic" },
  { title: "Enthiran", year: 2010, genre: "Sci-Fi", era: "classic" },
  { title: "Roja", year: 1992, genre: "Drama", era: "classic" },
  { title: "Bombay", year: 1995, genre: "Drama", era: "classic" },
  { title: "Mouna Ragam", year: 1986, genre: "Romance", era: "classic" },
  { title: "Jeans", year: 1998, genre: "Rom-Com", era: "classic" },

  // Modern 2010s-Present
  { title: "Vikram", year: 2022, genre: "Action Thriller", era: "modern" },
  { title: "Kaithi", year: 2019, genre: "Action Thriller", era: "modern" },
  { title: "Vada Chennai", year: 2018, genre: "Gangster Drama", era: "modern" },
  { title: "Soorarai Pottru", year: 2020, genre: "Biographical Drama", era: "modern" },
  { title: "Asuran", year: 2019, genre: "Drama", era: "modern" },
  { title: "96", year: 2018, genre: "Romance", era: "modern" },
  { title: "Mankatha", year: 2011, genre: "Heist Action", era: "modern" },
  { title: "Thuppakki", year: 2012, genre: "Action Thriller", era: "modern" },
  { title: "Kaththi", year: 2014, genre: "Action Drama", era: "modern" },
  { title: "Master", year: 2021, genre: "Action", era: "modern" },
  { title: "Jailer", year: 2023, genre: "Action", era: "modern" },
  { title: "Leo", year: 2023, genre: "Action Thriller", era: "modern" },
  { title: "Ponniyin Selvan", year: 2022, genre: "Historical Epic", era: "modern" },
  { title: "Ratsasan", year: 2018, genre: "Psycho Thriller", era: "modern" },
  { title: "Thani Oruvan", year: 2015, genre: "Action Thriller", era: "modern" },
  { title: "Jigarthanda", year: 2014, genre: "Neo-Noir", era: "modern" },
  { title: "Super Deluxe", year: 2019, genre: "Anthology Drama", era: "modern" },
  { title: "Vinnaithaandi Varuvaayaa", year: 2010, genre: "Romance", era: "modern" },
  { title: "Vikram Vedha", year: 2017, genre: "Crime Thriller", era: "modern" },
  { title: "Pariyerum Perumal", year: 2018, genre: "Drama", era: "modern" },
  { title: "Sarpatta Parambarai", year: 2021, genre: "Sports Drama", era: "modern" },
  { title: "Maharaja", year: 2024, genre: "Thriller", era: "modern" },
  { title: "Amaran", year: 2024, genre: "War Drama", era: "modern" },
  { title: "Mersal", year: 2017, genre: "Action", era: "modern" },
  { title: "Bigil", year: 2019, genre: "Sports Action", era: "modern" },
  { title: "Pichaikkaran", year: 2016, genre: "Drama", era: "modern" },
  { title: "Aadukalam", year: 2011, genre: "Drama", era: "modern" },
  { title: "Meiyazhagan", year: 2024, genre: "Feel-Good Drama", era: "modern" },

  // Iconic Comedies
  { title: "Panchathanthiram", year: 2002, genre: "Comedy", era: "comedy" },
  { title: "Vasool Raja MBBS", year: 2004, genre: "Comedy", era: "comedy" },
  { title: "Michael Madana Kama Rajan", year: 1990, genre: "Comedy", era: "comedy" },
  { title: "Sathi Leelavathi", year: 1995, genre: "Comedy", era: "comedy" },
  { title: "Soodhu Kavvum", year: 2013, genre: "Dark Comedy", era: "comedy" },
  { title: "Boss Engira Bhaskaran", year: 2010, genre: "Comedy", era: "comedy" },
  { title: "Friends", year: 2001, genre: "Comedy Drama", era: "comedy" },
  { title: "Ullathai Allitha", year: 1996, genre: "Comedy", era: "comedy" },
  { title: "Winner", year: 2003, genre: "Comedy", era: "comedy" },
  { title: "Kalakalappu", year: 2012, genre: "Comedy", era: "comedy" },
  { title: "Doctor", year: 2021, genre: "Dark Comedy", era: "comedy" },
  { title: "Love Today", year: 2022, genre: "Rom-Com", era: "comedy" },
  { title: "Comali", year: 2019, genre: "Comedy", era: "comedy" },
  { title: "Varuthapadatha Valibar Sangam", year: 2013, genre: "Comedy", era: "comedy" },
  { title: "OK OK", year: 2012, genre: "Rom-Com", era: "comedy" },
  { title: "Kadhala Kadhala", year: 1998, genre: "Comedy", era: "comedy" },
  { title: "Pammal K Sambandam", year: 2002, genre: "Comedy", era: "comedy" },
  { title: "Avvai Shanmugi", year: 1996, genre: "Comedy", era: "comedy" }
];

let timerHandle = null;

export function cleanup() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

export function getTurnInfo(room) {
  const ch = room?.ch;
  if (!ch || !Array.isArray(ch.order) || room.phase === "lobby" || room.phase === "over") return null;
  const actor = ch.order[ch.turnIndex || 0];
  return actor ? { playerId: actor, key: `ch:${ch.turnIndex}:${room.phase}`, label: "Your turn to act!" } : null;
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Movie pack",
      [
        { value: "all", label: "All Mix" },
        { value: "classic", label: "80s–00s" },
        { value: "modern", label: "2010s+" },
        { value: "comedy", label: "Comedy" },
        { value: "custom", label: "Custom Only" }
      ],
      opts.era || "all",
      (v) => onChange({ era: v })
    ),
    optionChips(
      "Turn timer",
      [60, 90, 120].map((n) => ({ value: n, label: `${n}s` })),
      Number(opts.turnSec || 90),
      (v) => onChange({ turnSec: v })
    ),
    optionChips(
      "Turns each",
      [1, 2].map((n) => ({ value: n, label: `${n}x` })),
      Number(opts.roundsPerPlayer || 1),
      (v) => onChange({ roundsPerPlayer: v })
    )
  );
  const customRow = el("div", null, "opt-row custom-pack-row");
  customRow.append(el("span", "Custom word pack (comma-separated, optional)", "opt-label"));
  const ta = document.createElement("textarea");
  ta.className = "input custom-pack-input";
  ta.rows = 2;
  ta.placeholder = "e.g. Filter Coffee, Standup Meeting, Monday Blues, Interstellar";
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
    .slice(0, 60)
    .map((title) => ({ title, year: "Custom", genre: "Squad Pack", era: "custom" }));
}

function getPool(era, customWords = "") {
  const custom = parseCustomWords(customWords);
  if (era === "custom") return custom.length ? custom : MOVIES;
  if (!era || era === "all") return custom.length ? [...custom, ...MOVIES] : MOVIES;
  const filtered = MOVIES.filter((m) => m.era === era);
  const base = filtered.length ? filtered : MOVIES;
  return custom.length ? [...custom, ...base] : base;
}

function drawMovie(era, usedTitles, customWords = "") {
  const all = getPool(era, customWords);
  const pool = all.filter((m) => !usedTitles.includes(m.title));
  const m = pickRandom(pool.length ? pool : all);
  return {
    title: m.title,
    year: m.year,
    genre: m.genre,
    words: m.title.trim().split(/\s+/).length
  };
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Dumb Charades.`);
    return;
  }
  const roundsEach = Number(room.options?.roundsPerPlayer || 1);
  let order = [];
  for (let i = 0; i < roundsEach; i++) order = order.concat(shuffle(playerIds));

  const scores = {};
  playerIds.forEach((id) => (scores[id] = 0));

  ctx.setMsg("");
  ctx.updateRoom({
    phase: "ready",
    scores,
    ch: {
      order,
      turnIndex: 0,
      movie: null,
      used: [],
      skipsLeft: 2,
      deadline: null,
      guesser: null
    },
    winner: null,
    log: ""
  });
}

function startTurn(ctx) {
  const { room } = ctx;
  const ch = room.ch || {};
  const era = room.options?.era || "all";
  const customWords = room.options?.customWords || "";
  const sec = Number(room.options?.turnSec || 90);
  const used = Array.isArray(ch.used) ? ch.used.slice() : [];
  const movie = drawMovie(era, used, customWords);
  used.push(movie.title);

  ctx.updateRoom({
    phase: "acting",
    "ch/movie": movie,
    "ch/used": used,
    "ch/skipsLeft": 2,
    "ch/deadline": Date.now() + sec * 1000,
    "ch/guesser": null,
    log: ""
  });
}

function skipMovie(ctx) {
  const { room } = ctx;
  const ch = room.ch || {};
  if ((ch.skipsLeft || 0) <= 0) return;
  const era = room.options?.era || "all";
  const customWords = room.options?.customWords || "";
  const used = Array.isArray(ch.used) ? ch.used.slice() : [];
  const movie = drawMovie(era, used, customWords);
  used.push(movie.title);

  ctx.updateRoom({
    "ch/movie": movie,
    "ch/used": used,
    "ch/skipsLeft": (ch.skipsLeft || 0) - 1
  });
}

function finishTurn(ctx, guesserId) {
  const { room, nameOf } = ctx;
  const ch = room.ch || {};
  const actorId = ch.order[ch.turnIndex];
  const scores = { ...(room.scores || {}) };
  let log = `Time's up! Nobody guessed "${ch.movie?.title || "?"}".`;

  if (guesserId) {
    scores[actorId] = (scores[actorId] || 0) + 10;
    scores[guesserId] = (scores[guesserId] || 0) + 10;
    log = `${nameOf(guesserId)} guessed it! +10 pts each to ${nameOf(guesserId)} & ${nameOf(actorId)}.`;
  }

  ctx.updateRoom({
    phase: "turn_end",
    scores,
    "ch/guesser": guesserId || null,
    "ch/deadline": null,
    log
  });
}

function nextTurn(ctx) {
  const { room, playerIds, nameOf } = ctx;
  const ch = room.ch || {};
  const nextIdx = (ch.turnIndex || 0) + 1;
  if (nextIdx >= (ch.order || []).length) {
    const scores = room.scores || {};
    const topScore = Math.max(...playerIds.map((id) => scores[id] || 0));
    const winners = playerIds.filter((id) => (scores[id] || 0) === topScore);
    ctx.updateRoom({
      phase: "over",
      winner: winners.map(nameOf).join(" & ")
    });
    return;
  }

  ctx.updateRoom({
    phase: "ready",
    "ch/turnIndex": nextIdx,
    "ch/movie": null,
    "ch/deadline": null,
    "ch/guesser": null,
    log: ""
  });
}

export function playAgain(ctx) {
  cleanup();
  ctx.updateRoom({
    phase: "lobby",
    scores: null,
    ch: null,
    winner: null,
    log: ""
  });
}

export function render(container, ctx) {
  cleanup();
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const ch = room.ch || {};
  const order = ch.order || [];
  const turnIdx = ch.turnIndex || 0;
  const actorId = order[turnIdx];
  const isActor = my === actorId;
  const scores = room.scores || {};

  if (room.phase === "ready") {
    container.append(
      el("div", `Turn ${turnIdx + 1} of ${order.length}`, "phase-tag"),
      el("h2", isActor ? "It's your turn to act!" : `${nameOf(actorId)} is up next!`)
    );
    const bannerWrap = el("div", null, "game-banner");
    bannerWrap.append(imgEl(CLAPPER_ART, "Kollywood Dumb Charades", "game-banner-img"));
    container.append(bannerWrap);

    if (isActor) {
      container.append(
        el("p", "Make sure nobody can see your phone screen, then reveal your secret Kollywood movie.", "note"),
        el("button", "Reveal movie & start timer", "btn go", () => startTurn(ctx))
      );
    } else {
      container.append(el("p", `Waiting for ${nameOf(actorId)} to start acting…`, "note"));
    }
    container.append(el("h3", "Standings", "section-head"), leaderboard(playerIds, scores, nameOf, [my, actorId]));
    return;
  }

  if (room.phase === "acting") {
    const movie = ch.movie || {};
    const totalSec = Number(room.options?.turnSec || 90);
    const deadline = ch.deadline || Date.now();

    container.append(
      el("div", `Turn ${turnIdx + 1} of ${order.length} · Acting: ${nameOf(actorId)}`, "phase-tag")
    );

    // Timer widget
    const timerBox = el("div", null, "timer-box");
    const clockEl = el("div", formatClock((deadline - Date.now()) / 1000), "timer-clock");
    const barTrack = el("div", null, "timer-track");
    const barFill = el("div", null, "timer-fill");
    barTrack.append(barFill);
    timerBox.append(clockEl, barTrack);
    container.append(timerBox);

    if (isActor) {
      const card = el("div", null, "movie-card has-banner");
      const art = imgEl(CLAPPER_ART, "Movie card", "movie-banner-img");
      const body = el("div", null, "movie-card-body");
      body.append(
        el("span", `${movie.words} word${movie.words === 1 ? "" : "s"} · ${movie.year} · ${movie.genre}`, "movie-kicker"),
        el("strong", movie.title || "?", "movie-title"),
        el("span", "No talking or lip-syncing — act it out!", "movie-sub")
      );
      card.append(art, body);
      container.append(card);

      if ((ch.skipsLeft || 0) > 0) {
        const skipBtn = el("button", `Skip movie (${ch.skipsLeft} left)`, "btn ghost", () => skipMovie(ctx));
        skipBtn.type = "button";
        container.append(skipBtn);
      }

      container.append(el("h3", "Someone guessed it?", "section-head"));
      const guessers = playerIds.filter((i) => i !== actorId);
      container.append(playerPicker(guessers, null, nameOf, (gid) => finishTurn(ctx, gid), () => "+10 each"));

      const giveUp = el("button", "Nobody guessed (end turn)", "btn ghost", () => finishTurn(ctx, null));
      giveUp.type = "button";
      container.append(giveUp);
    } else {
      const clue = el("div", null, "movie-card movie-clue has-banner");
      const art = imgEl(CLAPPER_ART, "Movie clue", "movie-banner-img");
      const body = el("div", null, "movie-card-body");
      body.append(
        el("span", "Clue", "movie-kicker"),
        el("strong", `${movie.words} word${movie.words === 1 ? "" : "s"}`, "movie-title"),
        el("span", "Shout your guesses out loud!", "movie-sub")
      );
      clue.append(art, body);
      container.append(clue);

      if (isHost) {
        const hostBar = el("div", null, "host-bar");
        const endBtn = el("button", "End turn (time's up)", "btn ghost", () => finishTurn(ctx, null));
        endBtn.type = "button";
        hostBar.append(endBtn);
        container.append(hostBar);
      }
    }

    const paint = () => {
      const rem = Math.max(0, (deadline - Date.now()) / 1000);
      clockEl.textContent = formatClock(rem);
      clockEl.classList.toggle("urgent", rem <= 15);
      barFill.style.width = `${Math.min(100, (rem / totalSec) * 100)}%`;
      barFill.classList.toggle("urgent", rem <= 15);
      if (rem <= 0) {
        clearInterval(timerHandle);
        timerHandle = null;
        if (isActor || isHost) {
          finishTurn(ctx, null);
        }
      }
    };
    paint();
    timerHandle = setInterval(paint, 250);
    return;
  }

  if (room.phase === "turn_end") {
    const movie = ch.movie || {};
    container.append(
      el("div", `Turn ${turnIdx + 1} of ${order.length}`, "phase-tag"),
      el("h2", movie.title || "Round over"),
      el("p", `${movie.year || ""} · ${movie.genre || ""}`, "note"),
      el("p", room.log, "callout " + (ch.guesser ? "callout-good" : "callout-danger")),
      el("h3", "Standings", "section-head"),
      leaderboard(playerIds, scores, nameOf, [my])
    );

    if (isHost || isActor) {
      const label = turnIdx + 1 >= order.length ? "See final winner" : "Next actor";
      const btn = el("button", label, "btn go", () => nextTurn(ctx));
      btn.type = "button";
      container.append(btn);
    } else {
      container.append(el("p", "Waiting for host to start the next turn…", "note center"));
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
