# THREADLOCK 🔒

**A daily tactical deduction vault for Reddit.** Five-by-five grid. Six probes. Four hidden nodes.
Sixty seconds. Built with Reddit Devvit Web, React 19, TypeScript, Tailwind CSS and Devvit Redis.

> Reddit’s Game of the Day Hackathon — daily game track.

---

## 1. Game overview

Every UTC day a deterministic vault is generated and published as a Reddit Interactive Post.
The post renders **THREADLOCK**: a 5×5 grid of thematic concept tiles (`A1`–`E5`) hiding four
target nodes — `#1 CORE`, `#2 BRIDGE`, `#3 ECHO`, `#4 KEYSTONE`.

The player has **six probes**. Each probe is a targeting ping:

| Probe result | What it means | Visual |
| --- | --- | --- |
| `LOCKED` | You hit a node. It locks and **re-broadcasts** the bearing to the next live node. | Emerald/gold glow + tier badge |
| `RESONANCE` | No hit, but a live node is within 2 tiles or shares your row/column. You get an **8-way arrow + exact Manhattan distance (Δ)** to the nearest live node, plus its cluster alignment. | Amber tile, arrow, Δ pill |
| `STATIC` | Cold. Nothing on this row or column, and nothing within 2 tiles. | Slate, struck-through, `ELIMINATED` |

Win by locking all four nodes before the six probes run out.

Because a cardinal bearing plus an exact Manhattan distance pins **exactly one tile**, a clean
read is a clean solve: lock the first node, follow its bearing, chain the other three. Every vault
is generated with a verified **4–5 probe solution path** (see `shared/cipherEngine.ts` and the
365-day solvability test).

---

## 2. Rules & scoring

**Rules**

1. One vault per UTC day (`2026-12-04`); the two previous days stay playable as `Archive #01` / `Archive #02`.
2. Six probes per vault session. Duplicate probes and probes after the round closes are rejected by the server.
3. Locks are permanent for the session. Hitting all four wins immediately, with probes to spare.
4. Daily runs count for the streak and the leaderboard; archive runs are practice (no streak impact).

**Scoring and progression**

| System | Rule |
| --- | --- |
| Streak | A daily win extends the streak. Winning on consecutive UTC days increments; a miss or a sealed vault resets it. Replaying the same day never double-counts. |
| Flair tiers | `0–2` 🔓 Initiate · `3–6` ⚡ Signal Runner · `7–13` 🔥 Threadbreaker · `14+` 👑 Grand Cipher |
| Flair equip | On a daily victory the server calls `reddit.setUserFlair` with the earned tier. If the subreddit has flair disabled the game continues and reports the fallback. |
| Percentile | "Beats X% of r/…" is computed from the probe-count histogram of finished sessions on that vault. Fewer probes ranks higher. |
| Leaderboard | `tl:leaderboard:streaks` holds each player's best current streak and flair; the drawer renders the top five. |
| Heatmap | Every probe increments the tile's community counter. At round end (or with the heatmap toggle) each tile shows a heat bar and its `% of Redditors probed`. |

---

## 3. Architecture

```
┌──────────────────────────────────────────────────────────────────────┐
│ REDDIT CLIENT (iOS · Android · web)                                  │
│ Interactive Post  →  Devvit web view iframe  ←  dist/client          │
│ React 19 · Tailwind 4 · typed fetch client (client/src/api.ts)        │
└───────────────▲───────────────────────────────┬──────────────────────┘
                │ GET  /api/init                │ POST /api/probe
                │ POST /api/share-comment       │ POST /api/demo/scenario
┌───────────────┴───────────────────────────────▼──────────────────────┐
│ DEVVIT WEB SERVER  (single CJS bundle → dist/server/index.cjs)       │
│                                                                      │
│  Hono router                        server/app.ts                    │
│   ├── /api/init                     sanitised vault + session         │
│   ├── /api/probe                    evaluate + persist + flair        │
│   ├── /api/share-comment            spoiler-free signal card          │
│   ├── /api/demo/scenario            judge actions                      │
│   └── /internal/menu/post-create    moderator post creation           │
│                                                                      │
│  ThreadlockService                  server/gameService.ts             │
│   ├── cipherEngine (pure)           shared/cipherEngine.ts            │
│   │     Mulberry32 · vault gen · evaluateProbe · reference solver      │
│   ├── KeyValueStore                 server/redisStore.ts              │
│   │     Devvit Redis adapter  |  in-memory adapter (local + tests)     │
│   └── RedditGateway                 server/redditService.ts           │
│         Snoovatar · setUserFlair · submitComment · submitCustomPost    │
└───────────────▲───────────────────────────────┬──────────────────────┘
                │                               │
        DEVVIT REDIS                     REDDIT API
   hashes + JSON documents        flair · comments · custom posts
```

**Request flow (probe)**

1. Web view `POST /api/probe { vaultKey, tileIndex }`.
2. Hono resolves request-scoped deps (Redis client, Reddit client, viewer context).
3. `generateVaultForKey(vaultKey)` returns the cached deterministic vault.
4. Session is loaded; duplicates, closed rounds and out-of-range tiles are rejected.
5. `evaluateProbe` returns `LOCKED | RESONANCE | STATIC` with vector and Δ.
6. Redis is updated: per-tile heat, session JSON, and on finish the histogram + leaderboard.
7. On victory the profile/streak/flair are updated and `reddit.setUserFlair` is attempted.
8. The response carries the session view, heatmap, leaderboard, and — only when the round is
   over — the full solution. Unfinished responses never include target indices.

### Repository layout

```
.
├── devvit.json                 # app manifest: post entrypoint, server, Redis + Reddit scopes
├── package.json                # dev / build / test / typecheck / lint / upload / playtest
├── vite.client.config.ts       # React + Tailwind → dist/client
├── vite.server.config.ts       # Hono → single CommonJS bundle dist/server/index.cjs
├── shared/
│   ├── types.ts                # every contract (vault, probes, profile, flair, telemetry, API)
│   ├── puzzleBank.ts           # 30 curated 5×5 boards × 5 semantic clusters
│   ├── cipherEngine.ts         # Mulberry32, vault generation, evaluateProbe, solver
│   └── scorecard.ts            # spoiler-free signal card builder
├── server/
│   ├── index.ts                # Devvit entrypoint (context, redis, reddit)
│   ├── app.ts                  # Hono routes + typed error mapping
│   ├── gameService.ts          # game rules, Redis keys, streak, flair, demos
│   ├── redisStore.ts           # KeyValueStore: Devvit + in-memory
│   ├── redditService.ts        # RedditGateway: Devvit + local preview
│   └── local.ts                # standalone dev server (npm start)
├── client/
│   ├── index.html
│   └── src/
│       ├── App.tsx             # shell, keyboard layer, layout
│       ├── useGame.ts          # controller hook
│       ├── api.ts              # typed fetch client
│       ├── index.css           # Obsidian & Ember theme, animations
│       └── components/         # Tile, VaultGrid, IdentityBar, ProbeMeter, drawer, …
├── scripts/video-pipeline/     # one-command demo video pipeline (see §9)
├── demo-video/                 # committed deliverables: 54 s MP4 + 3 screenshots
└── tests/
    ├── cipherEngine.test.ts    # determinism, probe math, solver, anti-cheat
    ├── serverApi.test.ts       # init/probe/share/demo integration (Supertest)
    ├── clientApp.test.tsx      # full UI smoke against the real API
    └── helpers/harness.ts
```

---

## 4. Local setup

Requirements: **Node ≥ 24** (repo tested on Node 26), npm 11.

```bash
npm install

# Option A — full local stack (Vite on :5199, API on :8787)
npm run dev

# Option B — API only, exactly what a judge demo needs
npm start                # http://127.0.0.1:8787
```

Open `http://127.0.0.1:5199`. Vite proxies `/api` to the local Hono server. The local server uses an
in-memory `KeyValueStore` and a `LocalRedditGateway`, so Snoovatar, flair and comment loops are
simulated end-to-end without Reddit credentials. `?userId=name` (or header `x-threadlock-user`)
selects an isolated local player — **local mode only**.

### Quality gates

```bash
npm run typecheck        # tsc --noEmit, strict
npm run lint             # ESLint 10 flat config
npm test                 # Vitest: engine + API + jsdom UI (41 tests)
npm run build            # dist/client + dist/server/index.cjs
```

### Devvit commands

```bash
npm run login            # devvit login (first time)
npm run build            # produce dist/client and dist/server before packaging
npm run upload           # build + devvit upload
npm run playtest         # devvit playtest against dev.subreddit

# target a specific test subreddit
DEVVIT_SUBREDDIT=my_test_sub npm run playtest
```

`devvit.json` requires `dist/client/index.html` and `dist/server/index.cjs`, so always run
`npm run build` (or `devvit playtest`, which runs the manifest `scripts.dev`) before uploading.

**Publish checklist**

1. `npm run typecheck && npm run lint && npm test && npm run build`.
2. `devvit upload` → version appears in the app account.
3. `devvit playtest` in your test subreddit; create a post from the mod menu item
   **“Create a THREADLOCK vault post”**.
   The menu endpoint (`POST /internal/menu/post-create`) always answers `200` with a Devvit
   `UiResponse`: `{ "navigateTo": "https://www.reddit.com/r/<sub>/comments/<id>/" }` on success,
   or `{ "showToast": "<reason>" }` when Reddit rejects the submission. Anything else (a bare
   `{ status }`, a relative path, or a 4xx/5xx body) makes Reddit show its generic
   “Something went wrong” toast.
4. Verify flair in *Mod tools → User flair* (see §6).
5. Submit for review, then `devvit publish`.

---

## 5. Environment & Redis schema

No secrets are required. All state lives in Devvit Redis (per installation).

| Key | Type | Contents |
| --- | --- | --- |
| `tl:day:{vaultKey}:heatmap` | hash | `t0…t24` probe counts · `probes` total · `sessions` finished · `sumProbes` · `h1…h6` probe-count histogram. TTL ≈ 45 days. |
| `tl:user:{userId}:day:{vaultKey}` | string (JSON) | `VaultSession`: probes, status (`ACTIVE`/`WON`/`LOST`), `startedAt`, `finishedAt`. |
| `tl:user:{userId}:profile` | string (JSON) | `UserProfile`: streak, best streak, `lastWinDay`, wins/plays, flair tier, Snoovatar. |
| `tl:leaderboard:streaks` | hash | `userId → { username, streak, bestStreak, flairTier, snoovatarUrl }`, sorted in the service. |

Each counter is an atomic `HINCRBY`; the session document is a single `SET`, so a retried request can
never double-count a probe (duplicates are rejected before any write). No cross-key transaction is
needed, which keeps the serverless probe path to one round trip per counter.

Manifest permissions (`devvit.json`):

```json
"permissions": {
  "redis": true,
  "reddit": { "enable": true, "scope": "user", "asUser": ["SUBMIT_POST", "SUBMIT_COMMENT"] }
}
```

Runtime contract: endpoints are serverless (one request, one response, ≤30 s, no websockets/fs).
The server bundle must be CommonJS — `vite.server.config.ts` emits `dist/server/index.cjs`.

### Anti-cheat model

* `Vault` (with `targets`) exists only inside `shared/cipherEngine.ts` on the server.
* `toPublicVault` strips targets; `GET /api/init` serialises only `PublicVault`. A test asserts the
  response has no `targets`/`tier` fields and no target index list.
* Probes are validated server-side (integer `0…24`, no duplicates, no probes after the round ends).
* Future vault keys are refused (`403`), so tomorrow's puzzle cannot be mined today.
* The solution is included **only** in responses where `status !== 'ACTIVE'`.

---

## 6. Subreddit configuration guide

1. **Install the app** in the subreddit (mod tools → Apps, or via `devvit playtest`).
2. **Grant mod permissions** to the app account for `flair` (needed for `setUserFlair`).
   If flair is disabled, THREADLOCK still records the streak and exposes the fallback in the drawer
   and in the flair notice — no broken flow.
3. **Enable user flair**: *Mod tools → User flair → Allow users to assign their own flair*. Creating
   templates is optional; the app writes flair text and colours directly (e.g. `🔥 Threadbreaker`).
4. **Create the daily post**: *Mod tools → Community actions → Create a THREADLOCK vault post*, or run
   `devvit playtest` and use the app menu item. The post renders the interactive game full-height.
5. **Optional settings**: set `dev.subreddit` in `devvit.json` for local playtesting; production posts
   work in any subreddit the app is installed in.
6. **Automation** (optional): schedule a daily post with a Devvit scheduler task pointing at
   `/internal/menu/post-create`, or a mod bot using the same endpoint.

---

## 7. Design system

* **Palette** — `#0B0F17` obsidian surface, `#131A26` elevated cards, `#FF4500` ember accent,
  `#10B981` lock emerald, `#F59E0B` resonance amber.
* **Type** — Inter for UI, JetBrains Mono for coordinates, meters and telemetry. Both are system/local
  font stacks: the web view makes **no external requests**, so no webfont CDN is used.
* **Interaction** — mouse/touch taps, `Arrow` keys to move the cursor, `Enter` to probe, `1`–`6` for the
  six quick actions, `Esc` to close drawer/rules.
* **Motion** — radar ripple on probe, lock snap on hits, streak pop on change, staggered demo reveal.
  All animations respect `prefers-reduced-motion`.
* **Ergonomics** — mobile-first from 360 px side-panel width to desktop, `max-width: 620px`, square tiles,
  no fixed viewport heights, drawer scrolls internally.

### Viewport budget (measured at 360 × 560, the Devvit side-panel / mobile iframe)

| Chrome | Height | Notes |
| --- | --- | --- |
| Identity bar | 44 px | Snoovatar + `u/name` + emoji flair + 🔥 streak on the left; `Today \| #01 \| #02` pills + `▶ Demo` on the right |
| Vault header | 40 px | `VAULT ID · Title`, subtitle, node counter, `▦` heatmap and `?` rules icon triggers |
| Probe energy | 32 px | One row: probes left, `n used`, six pips, four tier pips, lock count |
| Signal strip | 34 px | Two-line clamp with the last-probe chip |
| Tactical grid | 319 px | 61 px tiles, 4 px gaps, max-width 400 px |
| Focused-tile readout | 28 px | Ends at 545 px — still above the fold |
| **Grid bottom** | **506 px** | All five rows (`A1`–`E5`) above the fold with 54 px to spare; no horizontal overflow |

Quick actions and the legend sit below the fold by design; the board and its focused-tile
readout are fully playable without scrolling.

### Judge tooling inside the UI

| Control | Effect |
| --- | --- |
| **Load Winning Demo Scenario** | `auto_solve_demo`: four real server probes, victory state, flair upgrade (primes a two-day streak if the player has none), heatmap growth, drawer opener. |
| `Seed community` (key 1) | `seed_community`: realistic 25-tile percentages + 5-player Snoovatar leaderboard. |
| `Reset vault` (key 4) | `reset_session`: clears this player's probes so a judge can replay instantly. |
| `Post signal card` (key 5) | `share-comment`: posts the spoiler-free card (or stages it locally). |
| `Switch archive` (key 6) | cycles Today → Archive #01 → Archive #02. |

---

## 8. Verification actually run

```
npm install          → 668 packages, 0 errors
npm run typecheck    → exit 0
npm run lint         → exit 0
npm test             → 41/41 passing (3 files)
npm run build        → dist/client (index.html + js/css) and dist/server/index.cjs
GET  /api/init       → 200, sanitised vault, 25 tiles
POST /api/demo/scenario → 200 for seed_community / reset_session / prime_streak / auto_solve_demo
```

The UI tests render the real React tree against the real Hono app via a fetch adapter (no mocked game
logic). The engine suite additionally proves a 4–5 probe solution path for **365 consecutive days**.

---

## 9. Demo video pipeline

`demo-video/` ships exactly four committed deliverables:

```
demo-video/THREADLOCK_Demo_54s.mp4           54.0 s · 1920×1080 · H.264 + AAC · 6.4 MB
demo-video/screenshot-1-board.png            clean board, cursor mid-grid
demo-video/screenshot-2-victory-heatmap.png  victory drawer: stats, solution, leaderboard
demo-video/screenshot-3-reddit-comment.png   heatmap on + signal card in the comment thread
```

Every other file the pipeline writes (`voiceover.mp3`, `captions.srt`, `timeline.json`,
`raw_capture.webm`, `raw-meta.json`, `overlays/`, `verify-*.png`, `verification.json`) is a
regenerable intermediate and is listed in `.gitignore`. All of it is produced by code — no manual
editing:

```
npm run build:video      # voiceover → capture → master → verify (one shot, ~6 min)
npm run video:audio      # edge-tts narration + word-accurate captions.srt
npm run video:record     # 1920×1080@2x Playwright choreography + 3 screenshots
npm run video:master     # captions, chapter pills, ambient bed, H.264 encode
npm run video:verify     # ffprobe + black-frame + loudness + screenshot gate
```

Beyond the devDependencies (`playwright`, `ffmpeg-static`, `ffprobe-static`) the pipeline needs
Chromium (`npx playwright install chromium`) and Python 3 with `edge-tts`
(`py -3 -m pip install edge-tts`).

| Stage | Script | Output |
| --- | --- | --- |
| Narration | `scripts/video-pipeline/generate_audio.py` | `voiceover.mp3`, `captions.srt`, `timeline.json` — studio `en-US-AndrewNeural`, per-scene rate fitted so speech lands inside the 54 s edit, PowerShell `System.Speech` fallback |
| Capture | `scripts/video-pipeline/record_demo.mjs` | `raw_capture.webm`, `raw-meta.json`, `screenshot-1-board.png`, `screenshot-2-victory-heatmap.png`, `screenshot-3-reddit-comment.png` |
| Master | `scripts/video-pipeline/master_video.mjs` | `THREADLOCK_Demo_54s.mp4` (H.264 1080p30, CRF 18, AAC 192 kbps, faststart) |
| Gate | `scripts/video-pipeline/verify.mjs` | `verification.json` + `verify-{05,18,32,44,52}s.png` |

The capture drives the **real app against the real API**: it seeds community telemetry, primes a
2-day streak (`prime_streak`), then plays a genuine five-probe run over HTTP — resonance on `C3`
(`↑ Δ2`), `CORE` at `A4`, `BRIDGE` at `A1`, `ECHO` at `E1`, `KEYSTONE` at `E5` — so the win, the
`⚡ Signal Runner` flair upgrade and the Signal Card comment are produced by the server, not staged.

Reddit's permalink is preflighted first: headless Chromium is served a JS challenge, so the recorder
falls back to `scripts/video-pipeline/showcase.html`, a 1920×1080 dark-mode post frame with the live
app iframe, the `r/threadlock_game_dev` rail, and a comment thread that renders the real
`/api/share-comment` text. For the recording only, three developer affordances (`Seed community`,
`Reset vault`, `Switch archive`), the `Demo` shortcut, the `local preview` mode chip and the local
relay's "not sent to Reddit" transport notice are hidden so the frame reads like the deployed post.

---

## 10. License

BSD-3-Clause. Built for the Reddit Game of the Day Hackathon.
