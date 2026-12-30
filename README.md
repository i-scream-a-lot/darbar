# Darbar (दरबार)

A royal-court social-deduction and bluffing card game built on the *Coup* engine using secular Hindi-Urdu court terminology, implemented as a standalone zero-dependency **Deno 2.x + TypeScript** project.

Based on the [Darbar Board Game Rulebook](https://gist.github.com/i-scream-a-lot/8e18c21490076c42caf11e465f5a33fa).

## Quick Start

```bash
deno task check
deno task test
deno task start
```

Server binds to `http://localhost:8080` by default (configurable via `PORT` and `HOST`).

## Darbar Rules Summary

- **Players:** 2–6 (starting with 2 face-down Influence cards and 2 coins from the **Rajkosh**).
- **Deck:**
  - **2–3 players (20 cards):** 4× `Yuvaraj`, 4× `Senapati`, 4× `Jasoos`, 4× `Mantri`, 4× `Tahsildar`.
  - **4–6 players (21 cards):** adds 1× `Vetal`.
- **Mandatory 10+ Coin Rule:** Starting a turn with `10+` coins forces **Hathya** (8 coins) or, in 4+ player games, **Balidhaan** (10 coins).
- **Core Actions:** `Kamaai` (+1), `Qarz` (+2, blocked by `Tahsildar`), `Hathya` (8c coup), `Tax` (+3, `Tahsildar`), `Vadh` (3c assassinate, `Senapati`, blocked by `Yuvaraj` only), `Chori` (steal 2, 1 `Mantri`, blocked by `Mantri` or `Jasoos`), `Adal-Badal` (exchange, `Jasoos`).
- **New Mechanics:**
  - **Loot (2 `Mantri`s, req. 2+ Influence):** Single-Target (`3` coins from 1) or Table Loot (`1` coin each, clockwise). Defenders with 2+ Influence can block/escape by claiming **any named pair**.
  - **MaarKaat (`Vetal`, 5c non-refundable, 4+ only):** Name 1 role to purge clockwise. Defenders discard 1 copy or claim absence; `Vetal` may challenge absence claims (caught bluff = lose purged role + 1 extra Influence; wrong challenge = ladder penalty).
  - **Balidhaan (`Vetal`, 10c non-refundable, 4+ only):** Non-initiators decide clockwise whether to pay `5c` to escape; everyone else plus the initiator loses 1 Influence. **Anti-draw rule:** if resolving losses leaves 0 players alive, the initiator wins immediately (*"Hoon main Samrat."*).

## Explicit Engine Assumptions for Rulebook Ambiguities

1. **Balidhaan Step 1 vs Step 2 refund:** The rulebook states in Step 1 that challengers who paid a 5-coin escape/escrow are refunded if Vetal is caught bluffing, even though Step 2 is when players pay the 5-coin escape. The engine executes Step 1 challenge before Step 2 escapes, keeping the 10-coin entry in the Rajkosh on failed bluff.
2. **MaarKaat "forfeiting replacement draw":** On the 1st wrong absence challenge, the initiator loses 1 Influence (choosing if holding 2); on the 2nd wrong challenge, the initiator loses all remaining Influence immediately.
3. **Table Loot 0-coin / 1-card defenders:** 0-coin players are skipped (yield 0, no debt). 1-card players cannot claim a pair and automatically yield 1 coin after the action-challenge window passes.
4. **Frontend UI:** The full Darbar frontend (`public/`), bespoke Mughal/Indo-Persian card art (`public/assets/cards/`), animations, backend engine, bot AI, belief tracker, room manager, accounts API, and tests are updated exclusively for Darbar (supporting `LOOT_TABLE_RESPONSE`, `MAARKAAT_RESPONSE`, `MAARKAAT_CHALLENGE_DECISION`, `BALIDHAAN_ESCAPE`, named pair blocks, and `purgedRole` selection).

## Structure

- `server/types.ts` — Darbar strict types & WS protocol
- `server/constants.ts` — 6 roles, 11 actions, deck & cost constants
- `server/engine/gameEngine.ts` — Pure deterministic Darbar state machine
- `server/ai/beliefTracker.ts` — 20/21-card hypergeometric + pair-probability belief tracker
- `server/ai/botEngine.ts` — `easy` / `intermediate` / `expert` Darbar AI
- `server/rooms/roomManager.ts` — Multiplayer room & timer orchestration
- `server/accounts/accountStore.ts` — Persistent accounts & stats (`DARBAR_ACCOUNTS_PATH`)
- `server/tests/` — Engine, AI, room, and account tests
- `scripts/analyze_mechanics.ts` — Headless Monte Carlo simulation & mechanics indicator analyzer
- `server/db/database.ts` — Embedded SQLite database (`node:sqlite`, WAL mode) persisting accounts, ELO ratings, rating history, matches ledger, and scheduled rooms

## Multiplayer Platform Features

- **SQL Database (`node:sqlite`, WAL mode):** Persists accounts, sessions, ELO ratings, rating history, match records, and scheduled rooms at `DARBAR_DB_PATH` (default `data/darbar.sqlite`). Health endpoint: `GET /api/db/health`. *(Note: Render Free tier uses an ephemeral disk, so attach a Render Disk on Starter+ and set `DARBAR_DB_PATH=/var/data/darbar.sqlite` for persistence across deploys/restarts.)*
- **4 Bot Calibers:** `easy` (*Courtier*, ~900 ELO), `intermediate` (*Diwan*, ~1200 ELO), `expert` (*Vizier*, ~1500 ELO), and `grandmaster` (*Chanakya*, ~1800 ELO with 1v1 Hathya-race solver and adaptive bluff calibration).
- **Skill-Based Random Online Matchmaking & ELO Leaderboard:** Queue for 2P or 4P ranked games (`±150` ELO window expanding `+75` every 5s, optional skill-matched bot backfill after 15s). Full multiplayer ELO updates (`K=32` human-only, `K=16` bot-filled) power the sortable leaderboard and player dossier.
- **Scheduled Game Rooms:** Create future rooms (`POST /api/schedules`), RSVP seats (`POST /api/schedules/:code/rsvp`), view live `HH:MM:SS` countdowns, auto-open on timer expiry, and share deep links (`/?schedule=CODE`).
- **Instagram & Facebook Invites:** Dynamic Open Graph / Twitter Card preview tags on `/?room=` and `/?schedule=`, one-click **Facebook Share Dialog**, optional **Messenger Send Dialog** (`FACEBOOK_APP_ID`), **Instagram DM** formatted copy + inbox launcher, native Web Share API, and a downloadable **1080×1920 Story Card PNG** generator. *(Direct automated Instagram DM sending and friend-list import require Meta App Review / Business API credentials and are not used client-side.)*
