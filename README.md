# Friends Games

Real-time multiplayer party games hub plus solo office games — built with vanilla HTML, CSS, ES modules, Firebase Realtime Database, and a **live room chat drawer** (no build step required).

**Play live:** https://kishoreakash-2.github.io/office-games/

## Games Included

- **Mafia** (4–15 players) — Classic night/day hidden deduction with optional *Reveal role on vote-out* and *Doctor self-protect* settings, live partner picks, locked Detective inspection, and skip voting.
- **Raja Rani** (4–10 players) — Classic Tamil chit game (*Raja, Rani, Police, Thirudan*, plus royal court roles for 5–10 players) with fold-to-hide secret chits, two-tap accusation confirmation, and multi-round scoring. (At 4 players, Rani stays hidden automatically so the Police always chooses between 2 suspects.)
- **Name Place Animal Thing** (2–15 players) — Non-repeating A–Z word race with live debounced sync, `STOP!` countdown, automatic unique (10) / shared (5) / invalid (0) scoring, and host tap-to-veto.
- **Dumb Charades — Kollywood Edition** (3–15 players) — 74 curated Tamil movie titles (*All Mix*, *80s–00s*, *2010s+*, *Comedy*), turn timers, skips, and rotating actors.
- **UNO Flip** (2–10 players) — Full 112-card double-sided deck with **Light Side** (Red, Yellow, Green, Blue) and **Dark Side** (Pink, Teal, Orange, Purple), `FLIP` cards that flip every hand and the deck simultaneously, *Draw 5*, *Skip All*, *Wild Draw Color*, UNO call/catch (+2), and quick or 250/500-point matches.
- **Bluff** (2–12 players) — Equal cards dealt from **1, 2, or 3 standard decks**, opening mandatory **7 of Spades (7♠)**. Drop face-down cards claiming rank & suit (e.g., *3 × 7 of Hearts*), pass, or challenge **BLUFF!** to flip the cards — liar (or wrong challenger) takes the whole table pile. Includes a final-card challenge check before winning.
- **Ludo** (2–4 players) — Classic 15×15 board race in soft pastel Daisy Creative Co. colors with safe star squares, captures, triple-6 forfeit, bonus rolls, quick 2-token mode, and animated SVG die.
- **Citadels Revised** (2–7 players) — Authentic hidden role-drafting & city-building game with **Classic (1–8)** and **Revised** (*Tax Collector, Wizard, Patrician, Navigator*) character sets, 65-card district deck with working Unique powers, 7/8-district city goal, and full end-game scoring breakdown.
- **Escape the Manager** (Solo · 1 player) — Play infinity wrap-around Snake while the manager is away. Hit **Shift**, **Tab**, **Space**, or tap **Act Working** when footsteps approach to switch to a fake spreadsheet, code editor, or email draft and earn +50 stealth bonuses! High score is saved locally.
- **Vouching** (Solo · 1 player) — Cross-check paper payment vouchers against the ledger list by **date**, **vendor name**, and **₹ amount**. Link matching ledger rows for a bonus and stamp each voucher as *Match*, *Amount Diff*, *Date Diff*, or *Not in List*.

## Live Room Chat

Every multiplayer room includes a floating **DM-style live chat drawer** with real-time Firebase sync, unread badge counter, palette-matched avatars, quick reaction chips (`😂`, `🔥`, `👀`, `🤫`, `👏`, `😱`, `GG!`, `BLUFF!`), and a Mafia night-phase quiet reminder.

## Project Structure

```text
index.html          # Semantic shell, metadata, Open Graph tags, inline SVG favicon
styles.css          # Responsive clean light theme, game UIs, and live chat drawer
js/
  app.js            # Hub UI, Create/Join flow, solo launcher, invite hash (#CODE), lobby
  chat.js           # Real-time room chat drawer, unread badge, quick reactions
  firebase.js       # Firebase Realtime Database setup
  registry.js       # Game catalog and default options
  utils.js          # Shared DOM, timer, storage, clipboard, and Firebase helpers
  games/
    mafia.js
    rajarani.js
    npat.js
    charades.js
    unoflip.js
    bluff.js
    ludo.js
    citadels.js
    manager.js
    vouching.js
```

## Run Locally

Because the app uses native ES modules, serve it over HTTP rather than opening `index.html` directly as a file:

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.