# Friends Games

Real-time multiplayer party games hub plus solo office breaks — built with vanilla HTML, CSS, native ES modules, and Firebase Realtime Database (zero build step).

**Play live:** https://kishoreakash-2.github.io/office-games/

## Games Included (16)

### Multiplayer & Hybrid
- **Mafia** (4–15 players) — Classic night/day hidden deduction with optional role reveal and Doctor self-protect.
- **Raja Rani** (4–10 players) — Traditional Tamil chit game (*Raja, Rani, Police, Thirudan* + court roles) with fold-to-hide secret chits.
- **Name Place Animal Thing** (2–15 players) — A–Z word race with live sync, `STOP!` countdown, auto-scoring, host veto, and custom theme packs.
- **Dumb Charades** (3–15 players) — Kollywood edition with curated movie packs, custom word packs, turn timers, and rotating actors.
- **Draw & Guess** (2–10 players) — Live synced canvas drawing with colors, brush sizes, Undo/Clear, custom words, and instant guessing.
- **Imposter** (3–12 players) — Secret word deduction where everyone gets the word except the Imposter; give clues one by one, vote out the fake, and optional last guess.
- **UNO Flip** (2–10 players, *AI bots*) — Double-sided Light & Dark Side deck with `FLIP`, *Draw 5*, *Skip All*, *Wild Draw Color*, and UNO call/catch.
- **Bluff** (2–12 players, *AI bots*) — 1–3 decks starting with **7♠**; drop face-down claims or call **BLUFF!**.
- **Ludo** (2–4 players, *AI bots*) — 15×15 SVG board race with safe star zones, captures, triple-6 forfeit, and Quick 2-token mode.
- **Citadels Revised** (2–7 players, *AI bots*) — Hidden role-drafting & city-building with Classic (1–8) and Revised Edition characters.
- **Road Rash** (1–5 players, *AI bots*) — Pseudo-3D highway bike combat racer with traffic dodging, Nitro boost, oil slicks, boost pads, and left/right punch/kick takedowns across 3 tracks!
- **Turf Cricket** (2–8 players, *AI bots*) — Box cricket with batting timing bar, bowling line/length/speed, active fielding dives & catches, 1 / 3 / 5 overs, and bowlers rotating every over!

### Solo Breaks
- **Escape the Manager** — Infinity wrap-around Snake with fake Spreadsheet, Code Editor, and Email disguises, female portraits for *Micromanager*, snake skins, coffee power-ups, and per-mode high scores.
- **Vouching** — Audit paper payment vouchers against the ledger by date, vendor, and ₹ amount.
- **Office Wordle** — 5-letter word puzzle with Word of the Day and endless practice.
- **Memory Match** — 4×4 or 5×4 card pair matching with moves, timer, and combo counter.

## Platform Features
- **Live Chat**: Room & lounge messaging, reply-to quotes, typing indicator, system match events, and floating emoji reaction bursts.
- **AI Bots**: Quick Play vs Bots or `+ Add AI Bot Player` (`JARVIS`, `Samantha`, `TARS`, `WALL-E`, `Baymax`, `Skynet`, `HAL-9000`, `Ava`, `T-800`, `David`).
- **Room Tools**: Shareable `#CODE` invite link, built-in SVG QR code modal, Recent Rooms list, Spectator Mode, Game Night Tournament scoreboard, and optional turn timers.
- **Profile & PWA**: Light / Dark Mode toggle, synthesized Web Audio sound effects & haptics toggles, 12 unlockable badges, and installable PWA manifest + service worker.

## Run Locally

Serve over HTTP (required for ES modules):

```bash
python3 -m http.server 8000
```

Then open `http://localhost:8000`.