import { el, shuffle, pickRandom, playerPicker, optionChips, formatClock } from "../utils.js";

export const meta = {
  id: "otran",
  name: "Otran",
  tag: "Find the Spy · Tamil Spots",
  shortDesc: "Everyone shares a classic hangout spot — except the Otran. Ask clever questions and catch the spy!",
  minPlayers: 3,
  maxPlayers: 12,
  accent: "#3f7ca6",
  icon: `<circle cx="11" cy="11" r="6"/><path d="m20 20-4.2-4.2"/><path d="M9 11h4"/>`,
  rules: [
    "Everyone secretly sees the same hangout spot and a local role — except the Otran (Spy).",
    "Take turns asking each other tricky yes/no or vague questions about the place.",
    "Town wins if you vote out the Otran. The Otran wins by surviving the vote or guessing the spot!"
  ],
  defaultOptions: {
    spies: 1,
    minutes: 5
  }
};

const LOCATIONS = [
  { name: "Marina Beach", roles: ["Sundal Seller", "Balloon Vendor", "Morning Walker", "Horse Rider", "Beach Patrol", "Photographer"] },
  { name: "Tea Kadai", roles: ["Tea Master", "Vadai Maker", "Newspaper Uncle", "IT Employee", "College Student", "Regular Customer"] },
  { name: "Temple Festival (Thiruvizha)", roles: ["Priest", "Nadaswaram Player", "Flower Seller", "Toy Vendor", "Devotee", "Queue Guard"] },
  { name: "Mottai Maadi (Terrace)", roles: ["Kite Flyer", "Cricket Bowler", "Laundry Auntie", "Stargazer", "Exam Student", "Neighbour"] },
  { name: "Kalyana Mandapam", roles: ["Bride's Uncle", "Photographer", "Catering Server", "Saree Expert", "Stage Singer", "Priest"] },
  { name: "Chennai Local Train", roles: ["Ticket Examiner", "Samosa Vendor", "Window Seat Fan", "Office Commuter", "Guitarist", "Student"] },
  { name: "College Canteen", roles: ["Canteen Anna", "Backbencher", "Professor", "Maggi Lover", "Fresher", "Exam Crier"] },
  { name: "FDFS Cinema Theatre", roles: ["Projectionist", "Fan Club Leader", "Popcorn Vendor", "Ticket Agent", "Security", "Movie Critic"] },
  { name: "T. Nagar Silk Shop", roles: ["Salesman", "Billing Cashier", "Tired Shopper", "Saree Expert", "Tea Runner", "Floor Manager"] },
  { name: "Street Cricket Ground", roles: ["Umpire", "Fast Bowler", "Gully Keeper", "Window Breaker", "Scorekeeper", "Commentator"] },
  { name: "Hostel Mess", roles: ["Mess Warden", "Late Comer", "Idli Counter Staff", "Food Critic", "First Year", "Mess Rep"] },
  { name: "Railway Station", roles: ["Station Master", "Porter", "Announcer", "Tea Vendor", "Waiting Family", "Auto Driver"] },
  { name: "Bakery & Puff Shop", roles: ["Baker", "Egg Puff Fan", "Cashier", "School Kid", "Cake Buyer", "Tea Boy"] },
  { name: "Barber Saloon", roles: ["Hairstylist", "Massage Pro", "Newspaper Reader", "Waiting Kid", "Radio Listener", "Shop Owner"] },
  { name: "Filter Coffee Shop", roles: ["Coffee Master", "Cashier", "Morning Regular", "Tourist", "Server", "Sweets Counter"] },
  { name: "Auto Stand", roles: ["Senior Driver", "Traffic Cop", "Fare Negotiator", "Van Driver", "Tea Seller", "Passenger"] },
  { name: "Tuition Center", roles: ["Strict Sir", "Last Bencher", "Rank Holder", "Late Entry", "Notes Borrower", "Class Monitor"] },
  { name: "Fish Market", roles: ["Auctioneer", "Bargainer", "Ice Vendor", "Delivery Boy", "Stall Owner", "Chef"] }
];

let timerHandle = null;
let cardOpenKey = null;
let guessingOpen = false;
let pendingLoc = null;

export function cleanup() {
  if (timerHandle) {
    clearInterval(timerHandle);
    timerHandle = null;
  }
}

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Otrans (Spies)",
      [
        { value: 1, label: "1 spy" },
        { value: 2, label: "2 spies (6+)" }
      ],
      Number(opts.spies || 1),
      (v) => onChange({ spies: v })
    ),
    optionChips(
      "Discussion timer",
      [3, 5, 7].map((n) => ({ value: n, label: `${n} min` })),
      Number(opts.minutes || 5),
      (v) => onChange({ minutes: v })
    )
  );
  return wrap;
}

export function start(ctx) {
  const { playerIds, room } = ctx;
  if (playerIds.length < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players for Otran.`);
    return;
  }
  const loc = pickRandom(LOCATIONS);
  const desiredSpies = Number(room.options?.spies || 1);
  const spyCount = playerIds.length >= 6 ? Math.min(2, desiredSpies) : 1;
  const shuffledIds = shuffle(playerIds);
  const spies = shuffledIds.slice(0, spyCount);
  const roles = {};
  const roleDeck = shuffle(loc.roles);

  playerIds.forEach((id, idx) => {
    roles[id] = spies.includes(id) ? "Otran" : roleDeck[idx % roleDeck.length];
  });

  const mins = Number(room.options?.minutes || 5);
  guessingOpen = false;

  ctx.setMsg("");
  ctx.updateRoom({
    phase: "play",
    votes: null,
    ot: {
      location: loc.name,
      spies,
      roles,
      firstSpeaker: pickRandom(playerIds),
      deadline: Date.now() + mins * 60 * 1000,
      guessedLoc: null,
      votedOut: null
    },
    winner: null,
    log: ""
  });
}

function spyGuess(ctx, locName) {
  const { room, my, nameOf } = ctx;
  const ot = room.ot || {};
  const right = locName === ot.location;
  guessingOpen = false;
  ctx.updateRoom({
    phase: "over",
    "ot/guessedLoc": locName,
    winner: right ? "Otran" : "Town",
    log: right
      ? `${nameOf(my)} (Otran) guessed "${locName}" correctly!`
      : `${nameOf(my)} (Otran) guessed "${locName}" — wrong! The spot was ${ot.location}.`
  });
}

function revealVotes(ctx) {
  const { room, playerIds, nameOf } = ctx;
  const votes = room.votes || {};
  const ot = room.ot || {};
  const tally = {};
  playerIds.forEach((id) => {
    const t = votes[id];
    if (t) tally[t] = (tally[t] || 0) + 1;
  });
  const counts = Object.values(tally);
  const top = counts.length ? Math.max(...counts) : 0;
  const tops = Object.keys(tally).filter((t) => tally[t] === top);

  let out = null;
  let winner = "Otran";
  let log = "Tie vote — no one was caught, so the Otran escapes!";
  if (tops.length === 1) {
    out = tops[0];
    if ((ot.spies || []).includes(out)) {
      winner = "Town";
      log = `${nameOf(out)} was voted out — they were the Otran!`;
    } else {
      winner = "Otran";
      log = `${nameOf(out)} was innocent (${ot.roles?.[out] || "?"}). The Otran gets away!`;
    }
  }

  ctx.updateRoom({
    phase: "over",
    "ot/votedOut": out,
    winner,
    log
  });
}

export function playAgain(ctx) {
  cleanup();
  guessingOpen = false;
  pendingLoc = null;
  ctx.updateRoom({
    phase: "lobby",
    votes: null,
    ot: null,
    winner: null,
    log: ""
  });
}

export function render(container, ctx) {
  cleanup();
  const { room, my, isHost, playerIds, nameOf } = ctx;
  const ot = room.ot || {};
  const spies = ot.spies || [];
  const isSpy = spies.includes(my);
  const cardKey = `${ctx.code}-${ot.deadline || ""}`;
  const isOpen = cardOpenKey === cardKey;

  if (room.phase === "play") {
    const totalSec = Number(room.options?.minutes || 5) * 60;
    const deadline = ot.deadline || Date.now();

    container.append(
      el("div", "Question Time", "phase-tag"),
      el("h2", "Find the Otran!")
    );

    // Timer
    const timerBox = el("div", null, "timer-box");
    const clockEl = el("div", formatClock((deadline - Date.now()) / 1000), "timer-clock");
    const barTrack = el("div", null, "timer-track");
    const barFill = el("div", null, "timer-fill");
    barTrack.append(barFill);
    timerBox.append(clockEl, barTrack);
    container.append(timerBox);

    container.append(
      el("p", `${nameOf(ot.firstSpeaker)} asks the first question!`, "callout")
    );

    // Secret identity card
    const card = el(
      "button",
      null,
      "chit-card" + (isOpen ? (isSpy ? " open tone-danger" : " open tone-good") : ""),
      () => {
        cardOpenKey = isOpen ? null : cardKey;
        ctx.rerender();
      }
    );
    card.type = "button";
    if (!isOpen) {
      card.append(
        el("span", "SECRET ROLE", "chit-kicker"),
        el("strong", "Tap to view your spot & role", "chit-hidden"),
        el("span", "Tap again to hide it", "chit-sub")
      );
    } else if (isSpy) {
      card.append(
        el("span", "SPY", "chit-kicker"),
        el("strong", "You are the Otran!", "chit-role"),
        el("span", "Blend in, figure out the spot, and guess it before you're caught!", "chit-sub")
      );
    } else {
      card.append(
        el("span", `Your role: ${ot.roles?.[my] || "Local"}`, "chit-kicker"),
        el("strong", ot.location || "?", "chit-role"),
        el("span", "Ask questions without giving the spot away. Tap to hide.", "chit-sub")
      );
    }
    container.append(card);

    if (isSpy) {
      const guessToggle = el(
        "button",
        guessingOpen ? "Close location guess" : "Guess the location now",
        "btn" + (guessingOpen ? " ghost" : " go"),
        () => {
          guessingOpen = !guessingOpen;
          if (!guessingOpen) pendingLoc = null;
          ctx.rerender();
        }
      );
      guessToggle.type = "button";
      container.append(guessToggle);

      if (guessingOpen) {
        const grid = el("div", null, "loc-grid");
        LOCATIONS.forEach((loc) => {
          const btn = el(
            "button",
            loc.name,
            "loc-chip clickable" + (pendingLoc === loc.name ? " on" : ""),
            () => {
              pendingLoc = pendingLoc === loc.name ? null : loc.name;
              ctx.rerender();
            }
          );
          btn.type = "button";
          grid.append(btn);
        });
        container.append(el("p", "One shot! Pick a spot below, then confirm your guess:", "note"), grid);
        if (pendingLoc) {
          const confirmWrap = el("div", null, "confirm-bar");
          const confirmBtn = el("button", `Confirm guess: ${pendingLoc}`, "btn go", () => {
            const chosen = pendingLoc;
            pendingLoc = null;
            spyGuess(ctx, chosen);
          });
          confirmBtn.type = "button";
          confirmWrap.append(confirmBtn);
          container.append(confirmWrap);
        }
      }
    }

    // Location reference list so everyone (esp. Otran) knows the possibilities
    const refDetails = el("details", null, "ref-details");
    refDetails.append(el("summary", `Possible hangout spots (${LOCATIONS.length})`));
    const refGrid = el("div", null, "loc-grid");
    LOCATIONS.forEach((loc) => refGrid.append(el("span", loc.name, "loc-chip")));
    refDetails.append(refGrid);
    container.append(refDetails);

    if (isHost) {
      const hostBar = el("div", null, "host-bar");
      const voteBtn = el("button", "Stop clock & start vote", "btn go", () => {
        ctx.updateRoom({ phase: "vote" });
      });
      voteBtn.type = "button";
      hostBar.append(voteBtn);
      container.append(hostBar);
    }

    const paint = () => {
      const rem = Math.max(0, (deadline - Date.now()) / 1000);
      clockEl.textContent = formatClock(rem);
      clockEl.classList.toggle("urgent", rem <= 30);
      barFill.style.width = `${Math.min(100, (rem / totalSec) * 100)}%`;
      barFill.classList.toggle("urgent", rem <= 30);
      if (rem <= 0) {
        clearInterval(timerHandle);
        timerHandle = null;
        if (isHost) ctx.updateRoom({ phase: "vote" });
      }
    };
    paint();
    timerHandle = setInterval(paint, 250);
    return;
  }

  if (room.phase === "vote") {
    const votes = room.votes || {};
    const countFor = (id) => playerIds.filter((x) => votes[x] === id).length;
    const votedCount = playerIds.filter((x) => votes[x]).length;

    container.append(
      el("div", "Final Vote", "phase-tag"),
      el("h2", "Who is the Otran?"),
      el("p", "Vote for the player who seemed most lost about the spot.", "note")
    );

    const targets = playerIds.filter((i) => i !== my);
    container.append(
      playerPicker(
        targets,
        votes[my],
        nameOf,
        (t) => ctx.setPath(`votes/${my}`, votes[my] === t ? null : t),
        (t) => {
          const c = countFor(t);
          return c ? `${c} vote${c === 1 ? "" : "s"}` : "";
        }
      )
    );

    if (isHost) {
      const hostBar = el("div", null, "host-bar");
      hostBar.append(
        el("p", `${votedCount}/${playerIds.length} votes in.`, "note center"),
        el("button", "Reveal votes", "btn go", () => revealVotes(ctx))
      );
      container.append(hostBar);
    }
    return;
  }

  // Over
  container.append(
    el("div", "Game Over", "phase-tag"),
    el("h2", `${room.winner} win!`),
    el("p", `The spot was: ${ot.location || "?"}`, "callout callout-gold"),
    el("p", room.log, "note")
  );

  const list = el("div", null, "reveal-list");
  playerIds.forEach((id) => {
    const spy = spies.includes(id);
    const row = el("div", null, "reveal-row");
    row.append(
      el("span", nameOf(id), "reveal-name"),
      el("span", spy ? "Otran (Spy)" : (ot.roles?.[id] || "Local"), "badge " + (spy ? "badge-danger" : "badge-good"))
    );
    list.append(row);
  });
  container.append(list);

  if (isHost) {
    const btn = el("button", "Back to lobby", "btn go", () => playAgain(ctx));
    btn.type = "button";
    container.append(btn);
  } else {
    container.append(el("p", "Waiting for the host to start again…", "note center"));
  }
}
