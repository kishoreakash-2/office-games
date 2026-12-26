import { el, imgEl, shuffle, pickRandom, playerPicker, optionChips } from "../utils.js";

const ROLE_ART = {
  Mafia: "./assets/mafia_role.jpg",
  Doctor: "./assets/doctor_role.jpg",
  Detective: "./assets/detective_role.jpg",
  Villager: "./assets/villager_role.jpg"
};

let cardHiddenKey = null;

export const meta = {
  id: "mafia",
  name: "Mafia",
  tag: "Night & Day Deduction",
  shortDesc: "Hidden killers strike at night. Debate, bluff, and vote them out by day.",
  cover: "./assets/mafia_role.jpg",
  minPlayers: 4,
  maxPlayers: 15,
  accent: "#c92a3e",
  icon: `<path d="M12 3c-2.5 0-4.5 1.5-5 4h10c-.5-2.5-2.5-4-5-4Z"/><path d="M3 10h18"/><path d="M6.5 14.5a2 2 0 1 0 4 0a2 2 0 0 0-4 0Z"/><path d="M13.5 14.5a2 2 0 1 0 4 0a2 2 0 0 0-4 0Z"/><path d="M10.5 14.5h3"/>`,
  rules: [
    "Roles are dealt secretly: Mafia, Villagers, plus Doctor & Detective for 6+ players.",
    "At night, Mafia pick a target, Doctor protects someone, and Detective checks one player.",
    "By day, everyone discusses and votes to eliminate a suspect.",
    "Villagers win when all Mafia are out. Mafia win when they equal or outnumber the rest."
  ],
  defaultOptions: {
    revealRole: "yes",
    doctorSelfSave: "yes"
  }
};

export function renderOptions(opts, onChange) {
  const wrap = el("div", null, "opts-block");
  wrap.append(
    optionChips(
      "Reveal role on vote-out",
      [
        { value: "yes", label: "Show" },
        { value: "no", label: "Hide" }
      ],
      opts.revealRole || "yes",
      (v) => onChange({ revealRole: v })
    ),
    optionChips(
      "Doctor self-protect",
      [
        { value: "yes", label: "Allowed" },
        { value: "no", label: "No" }
      ],
      opts.doctorSelfSave || "yes",
      (v) => onChange({ doctorSelfSave: v })
    )
  );
  return wrap;
}

export function getBodyClass(room) {
  return room && room.phase === "day" ? "day" : "";
}

export function start(ctx) {
  const { playerIds } = ctx;
  const n = playerIds.length;
  if (n < meta.minPlayers) {
    ctx.setMsg(`Need at least ${meta.minPlayers} players to start Mafia.`);
    return;
  }
  const mafiaCount = n >= 11 ? 3 : n >= 7 ? 2 : 1;
  let list = Array(mafiaCount).fill("Mafia");
  if (n >= 6) list.push("Doctor", "Detective");
  while (list.length < n) list.push("Villager");
  list = shuffle(list);

  const roles = {};
  const up = {
    roles,
    phase: "night",
    round: 1,
    night: null,
    votes: null,
    winner: null,
    log: ""
  };
  playerIds.forEach((id, i) => {
    roles[id] = list[i];
    up[`players/${id}/alive`] = true;
  });
  ctx.setMsg("");
  ctx.updateRoom(up);
}

function applyWin(room, aliveIds, up, deadId) {
  const remaining = aliveIds.filter((i) => i !== deadId);
  const mafiaLeft = remaining.filter((i) => room.roles[i] === "Mafia").length;
  const othersLeft = remaining.length - mafiaLeft;
  if (mafiaLeft === 0) {
    up.phase = "over";
    up.winner = "Villagers";
  } else if (mafiaLeft >= othersLeft) {
    up.phase = "over";
    up.winner = "Mafia";
  }
}

function endNight(ctx) {
  const { room, aliveIds, nameOf } = ctx;
  const night = room.night || {};
  const mafiaVotes = aliveIds
    .filter((i) => room.roles[i] === "Mafia" && night[i])
    .map((i) => night[i]);
  const doctorId = aliveIds.find((i) => room.roles[i] === "Doctor");
  const savedId = doctorId ? night[doctorId] : null;

  let kill = null;
  if (mafiaVotes.length) {
    const tally = {};
    mafiaVotes.forEach((t) => (tally[t] = (tally[t] || 0) + 1));
    const top = Math.max(...Object.values(tally));
    const tops = Object.keys(tally).filter((t) => tally[t] === top);
    kill = pickRandom(tops);
  }

  const died = kill && kill !== savedId ? kill : null;
  const up = {
    night: null,
    votes: null,
    phase: "day",
    log: died
      ? `${nameOf(died)} was eliminated during the night.`
      : "Morning breaks — nobody died tonight."
  };
  if (died) up[`players/${died}/alive`] = false;
  applyWin(room, aliveIds, up, died);
  ctx.updateRoom(up);
}

function endDay(ctx) {
  const { room, aliveIds, nameOf } = ctx;
  const votes = room.votes || {};
  const tally = {};
  aliveIds.forEach((i) => {
    const target = votes[i];
    if (target && target !== "SKIP") tally[target] = (tally[target] || 0) + 1;
  });

  const skipCount = aliveIds.filter((i) => votes[i] === "SKIP").length;
  const counts = Object.values(tally);
  const top = counts.length ? Math.max(...counts) : 0;
  const tops = Object.keys(tally).filter((t) => tally[t] === top);
  const revealRole = (room.options?.revealRole || "yes") === "yes";

  const up = {
    night: null,
    votes: null,
    phase: "night",
    round: (room.round || 1) + 1,
    log: "Nobody was voted out (tie or skipped)."
  };
  let out = null;
  if (tops.length === 1 && top > skipCount) {
    out = tops[0];
    up[`players/${out}/alive`] = false;
    up.log = revealRole
      ? `${nameOf(out)} was voted out. They were ${room.roles[out]}.`
      : `${nameOf(out)} was voted out. Their role stays hidden.`;
  }
  applyWin(room, aliveIds, up, out);
  ctx.updateRoom(up);
}

export function playAgain(ctx) {
  cardHiddenKey = null;
  const up = {
    phase: "lobby",
    roles: null,
    night: null,
    votes: null,
    winner: null,
    log: "",
    round: null
  };
  ctx.playerIds.forEach((id) => (up[`players/${id}/alive`] = true));
  ctx.updateRoom(up);
}

export function render(container, ctx) {
  const { room, my, isHost, playerIds, aliveIds, nameOf, players } = ctx;
  const me = players[my];
  const role = (room.roles || {})[my];
  const opts = { ...meta.defaultOptions, ...(room.options || {}) };

  if (room.phase === "night") {
    container.append(
      el("div", `Night ${room.round || 1} · ${aliveIds.length} alive`, "phase-tag"),
      el("h2", "Everyone sleeps…")
    );
    if (room.log) container.append(el("p", room.log, "callout"));

    const night = room.night || {};
    const sel = night[my];

    const roleCard = (roleName, toneClass, desc) => {
      const key = `${ctx.code}-${room.round || 1}-${my}`;
      const hidden = cardHiddenKey === key;
      const card = el(
        "button",
        null,
        `flash-card ${toneClass}` + (hidden ? " is-hidden" : ""),
        () => {
          cardHiddenKey = hidden ? null : key;
          ctx.rerender();
        }
      );
      card.type = "button";
      if (hidden) {
        const artWrap = el("div", null, "flash-art");
        artWrap.append(imgEl("./assets/raja_chit_back.jpg", "Hidden role card", "flash-img"));
        const info = el("div", null, "flash-info");
        info.append(
          el("div", "Role Hidden", "role-kicker"),
          el("div", "Tap to peek", "role-title"),
          el("p", "Tap again to shield your card from nearby friends.", "role-desc")
        );
        card.append(artWrap, info);
      } else {
        const artWrap = el("div", null, "flash-art");
        artWrap.append(imgEl(ROLE_ART[roleName] || ROLE_ART.Villager, `${roleName} role`, "flash-img"));
        const info = el("div", null, "flash-info");
        info.append(
          el("div", "Your Secret Role", "role-kicker"),
          el("div", roleName, "role-title"),
          el("p", desc, "role-desc"),
          el("span", "Tap card to hide", "flash-hint")
        );
        card.append(artWrap, info);
      }
      return card;
    };

    if (!me.alive) {
      container.append(el("p", "You are out of the game. Watch quietly until the end.", "note"));
    } else if (role === "Mafia") {
      const mateIds = Object.keys(room.roles).filter((i) => room.roles[i] === "Mafia" && i !== my);
      const mateNames = mateIds.map((id) => nameOf(id) + (players[id]?.alive === false ? " (out)" : "")).join(", ");
      container.append(
        roleCard(
          "Mafia",
          "role-danger",
          (mateIds.length ? `Partners: ${mateNames}. ` : "") + "Pick who to eliminate tonight."
        )
      );

      const targets = aliveIds.filter((i) => room.roles[i] !== "Mafia");
      container.append(
        playerPicker(
          targets,
          sel,
          nameOf,
          (t) => ctx.setPath(`night/${my}`, sel === t ? null : t),
          (t) => {
            const matePicks = mateIds
              .filter((m) => players[m]?.alive && night[m] === t)
              .map(nameOf);
            return matePicks.length ? `Partner: ${matePicks.join(", ")}` : "";
          }
        )
      );
    } else if (role === "Doctor") {
      container.append(roleCard("Doctor", "role-gold", "Pick one player to protect from the Mafia tonight."));
      const targets = opts.doctorSelfSave === "no" ? aliveIds.filter((i) => i !== my) : aliveIds;
      container.append(
        playerPicker(targets, sel, nameOf, (t) => ctx.setPath(`night/${my}`, sel === t ? null : t))
      );
    } else if (role === "Detective") {
      container.append(
        roleCard(
          "Detective",
          "role-gold",
          sel ? "Investigation locked for tonight." : "Pick one player to check if they are Mafia."
        )
      );
      if (sel) {
        const isMaf = room.roles[sel] === "Mafia";
        container.append(
          el(
            "div",
            `${nameOf(sel)} is ${isMaf ? "MAFIA" : "not Mafia"}.`,
            "callout " + (isMaf ? "callout-danger" : "callout-good")
          )
        );
      } else {
        const targets = aliveIds.filter((i) => i !== my);
        container.append(playerPicker(targets, sel, nameOf, (t) => ctx.setPath(`night/${my}`, t)));
      }
    } else {
      container.append(roleCard("Villager", "", "Keep your eyes closed until morning breaks."));
    }

    if (isHost) {
      const actorsNeeded = aliveIds.filter((i) => ["Mafia", "Doctor", "Detective"].includes(room.roles[i]));
      const actorsDone = actorsNeeded.filter((i) => night[i]).length;
      const hint = el("p", `${actorsDone}/${actorsNeeded.length} night actions submitted.`, "note center");
      const btn = el("button", "Wake everyone (end night)", "btn go", () => endNight(ctx));
      btn.type = "button";
      container.append(el("div", null, "host-bar", null));
      container.lastChild.append(hint, btn);
    }
    return;
  }

  if (room.phase === "day") {
    container.append(
      el("div", `Day ${room.round || 1} · ${aliveIds.length} alive`, "phase-tag"),
      el("h2", "Debate & Vote")
    );
    if (room.log) container.append(el("p", room.log, "callout"));

    const votes = room.votes || {};
    const countFor = (id) => aliveIds.filter((x) => votes[x] === id).length;
    const skipCount = aliveIds.filter((x) => votes[x] === "SKIP").length;
    const votedCount = aliveIds.filter((x) => votes[x]).length;

    container.append(el("p", "Talk it out aloud, then vote who to eliminate.", "note"));

    if (me.alive) {
      const targets = aliveIds.filter((i) => i !== my);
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
      const skipBtn = el(
        "button",
        `Skip vote${skipCount ? ` (${skipCount})` : ""}`,
        "btn ghost" + (votes[my] === "SKIP" ? " on" : ""),
        () => ctx.setPath(`votes/${my}`, votes[my] === "SKIP" ? null : "SKIP")
      );
      skipBtn.type = "button";
      container.append(skipBtn);
    } else {
      container.append(el("p", "You are out. Watch the debate quietly.", "note"));
    }

    if (isHost) {
      const hostBar = el("div", null, "host-bar");
      hostBar.append(
        el("p", `${votedCount}/${aliveIds.length} players have voted.`, "note center"),
        el("button", "Count votes (end day)", "btn go", () => endDay(ctx))
      );
      container.append(hostBar);
    }
    return;
  }

  // Game Over
  container.append(
    el("div", "Game Over", "phase-tag"),
    el("h2", `${room.winner} win!`)
  );
  if (room.log) container.append(el("p", room.log, "callout"));

  const list = el("div", null, "reveal-list");
  playerIds.forEach((id) => {
    const alive = players[id]?.alive;
    const r = room.roles?.[id] || "?";
    const row = el("div", null, "reveal-row" + (alive ? "" : " dead"));
    const left = el("div", null, "reveal-left");
    left.append(
      imgEl(ROLE_ART[r] || ROLE_ART.Villager, r, "role-thumb"),
      el("span", nameOf(id), "reveal-name")
    );
    row.append(
      left,
      el("span", r, "badge " + (r === "Mafia" ? "badge-danger" : r === "Villager" ? "" : "badge-gold"))
    );
    list.append(row);
  });
  container.append(list);

  if (isHost) {
    const btn = el("button", "Back to lobby", "btn go", () => playAgain(ctx));
    btn.type = "button";
    container.append(btn);
  } else {
    container.append(el("p", "Waiting for the host to start another round…", "note center"));
  }
}
