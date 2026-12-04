# THREADLOCK — Pitch & Judge Demo

**One line:** Reddit’s 60-second daily deduction vault. Six probes, four hidden nodes, one shared
subreddit brain — and a flair that proves you were right.

---

## 1. 55-second video / live pitch script

> Hard cap: 55 seconds. Timestamps are for the recording; the live version uses the same beats.

### `0:00–0:10` — Hook

**On screen:** the THREADLOCK grid idling in an Interactive Post, streak counter at `🔥 6`.

> “Every subreddit has a morning problem: nothing to come back for. THREADLOCK is a daily vault.
> Five-by-five. Six probes. Four hidden nodes. Everyone on the subreddit gets the same board —
> and only one chance to read it clean.”

### `0:10–0:30` — Live gameplay (the actual solve)

**Action:** tap **▶ Demo** in the top-right of the 44 px identity bar → tiles snap in sequence.

> “One tap loads a real winning run — same server rules as a player, no shortcuts. Probe `A1`:
> resonance, north-east, delta three. Cardinal bearing plus exact distance means one tile —
> that’s the CORE. Lock it, and the node re-broadcasts: east, delta four. BRIDGE. South. ECHO.
> West. KEYSTONE. Four locks, four probes, two still in the tank.”

**On screen:** `2/6` probes left, tier badges `#1 CORE → #4 KEYSTONE`, streak popping to `🔥 3`
(the demo primes an honest two-day streak so the flair upgrade is visible).

### `0:30–0:45` — The Reddit loop

**Action:** the telemetry drawer opens → flair line → **Post Signal Card to Comments** → heatmap on.

> “Victory writes to Redis and equips the earned flair — Threadbreaker, in the subreddit’s own
> flair list. One click posts a spoiler-free signal card: probes, time, percentile, streak. No
> coordinates, no words — just proof. Every probe also feeds the community heatmap, so the
> subreddit can watch itself think. And the top-streak board gives tomorrow a leader to chase.”

### `0:45–0:55` — Developer Funds vision

> “Thirty curated boards, a two-day archive, and per-subreddit daily leaderboards turn a single
> puzzle into a habit loop: same vault, new day, visible progress. That’s D1 return, D7 retention,
> and a flair economy the community can actually flex. THREADLOCK — one vault a day, one thread
> at a time.”

---

## 2. Judge demo click-path (90 seconds, no typing)

**Prep:** `npm install && npm run dev` → open `http://127.0.0.1:5199` (or open the live post).

| Step | Where | What you see |
| --- | --- | --- |
| 1 | Top bar (44 px) | Snoovatar, `u/…`, flair badge `🔓 Initiate`, `🔥 0` streak on the left; `Today / #01 / #02` pills and the `▶ Demo` trigger on the right. Directly below: a 40 px vault header with the board title and the `▦` heatmap / `?` rules icon triggers. |
| 2 | Grid | 25 labelled tiles (`A1`–`E5`), each with a concept word and cluster. Probe meter reads `0/6`, locks `0/4`. All five rows sit above the fold in a 360 × 560 iframe (grid bottom at 506 px). |
| 3 | Press **1** (`Seed community`) | 25 tiles light up with `% of Redditors probed` bars and a 5-player Snoovatar streak board. This is the “subreddit already plays this” state. |
| 4 | Tap **▶ Demo** | Four real probes replay with a staggered snap: CORE → BRIDGE → ECHO → KEYSTONE. Meter drops to `2/6` left, streak increments, flair upgrades, heatmap grows. |
| 5 | Telemetry drawer | `🔓 VAULT BREACHED`, `4/6`, solve time, `BEATS X% of r/…`, streak, solution tiles, top-streak leaderboard, and the live signal-card preview. |
| 6 | **Post Signal Card to Comments** | Spoiler-free card posted (local mode: staged with permalink preview). |
| 7 | **Replay this vault** / key **4** | Session cleared, `6/6` probes restored, tiles back to unprobed. |
| 8 | Key **6** | Cycles to `Archive #01`, a different deterministic vault from a different board. |
| 9 | Key **3** | “How to play (15s)” rules popover, then `Esc`. |
| 10 | `npm test` | 41 passing tests: engine determinism, 365-day solvability, API anti-cheat, full UI round. |

### Keyboard-only path

`1` seed · `2` heatmap · `3` rules · `4` reset · `5` post card · `6` archive ·
`Arrow keys` move the cursor · `Enter` probes · `Esc` closes overlays.

### Talking points while the demo runs

* **Deterministic, not random:** `vaultKey → Mulberry32 → board → 4 targets`, cached, identical on every server.
* **Fair:** the client never receives target indices until the round is over; a test asserts it.
* **Fast:** a probe is one Redis round trip; the whole session fits in a single JSON document.
* **Native to Reddit:** Snoovatar identity in, flair and comments out; no external accounts.

---

## 3. Prepared answers — top 5 judge questions

### Q1. “How do you stop cheating — the client could inspect the grid.”

* The vault object that contains `targets` never leaves the server. `/api/init` serialises
  `toPublicVault()`, which has an explicit allow-list of fields (`vaultId`, `tiles`, `clusterTags`,
  `maxProbes`, `targetCount`).
* The solution and heatmap are attached only when `session.status !== 'ACTIVE'`.
* Probes are validated server-side: integer `0–24`, no duplicates, no probes on a closed round,
  and vault keys outside `today-29…today` are rejected with `403` so tomorrow’s board can’t be mined.
* The server recomputes `generateVaultForKey(vaultKey)` per request, so a tampered client can’t
  submit a fake vault: the key is the only input, and its space is one value per UTC day.
* Tests: `serverApi.test.ts` asserts the init payload has no `targets`/`tier` fields, and
  `clientApp.test.tsx` plays a full round through the real API.

### Q2. “What happens at daily rollover — is it really the same for everyone?”

* The vault key is the **UTC calendar day** (`YYYY-MM-DD`), computed from an injectable clock.
* `Mulberry32(hash(vaultKey + board))` is a pure function; targets are drawn deterministically from it,
  then filtered for spatial spread and a verified 4–5-probe solution path.
* Boards cycle through the 30 curated boards by epoch day, so the menu never repeats inside a month.
* Vaults are memoised in-process; two identical keys can never produce two different boards.
* The engine test generates **365 consecutive days** and asserts: identical output for identical keys,
  four distinct targets, all four corner quadrants occupied, and a ≤5-probe solution for every day.
* The two previous days remain playable as archives — same determinism, no streak impact.

### Q3. “Small subreddit — won’t the heatmap and leaderboard be empty?”

* Empty is a state, not a bug: tiles simply don’t show a heat bar until probes exist, and the drawer
  explains the board is waiting for streaks.
* `POST /api/demo/scenario {"scenario":"seed_community"}` seeds a realistic 25-tile distribution and a
  5-player Snoovatar board for demos and screenshots.
* Percentile is computed from the vault’s own histogram, so day one still gives a meaningful
  “beats X%” from the first few finishes; with a single session it resolves to a sensible value
  rather than dividing by zero.
* The game is designed to be fun without the crowd: the solve is personal, the streak is personal,
  and the heatmap is a bonus layer rather than a requirement.

### Q4. “Mobile ergonomics — does it fit the Reddit web view?”

* Mobile-first: a single 620 px-max column, 5×5 square tiles, 6–8 px gaps; at a 360 px side panel the
  tiles stay tappable (≈58 px) with 9–10 px labels and no horizontal scroll.
* No fixed viewport heights. The page scrolls naturally; only the post-game drawer scrolls internally
  (`max-height: 88dvh`), so nothing is clipped when the keyboard or browser chrome appears.
* Tap targets are ≥ 40 px; the whole grid is reachable with arrow keys + `Enter`, and every quick
  action has a numbered button as well as a `1–6` shortcut.
* Tested in the jsdom UI suite for structure and in the browser preview at 360 px and desktop width.
* `prefers-reduced-motion` disables ripple/snap/pop animations.

### Q5. “How does this earn Developer Funds retention?”

* **D1:** one shared daily board + a 60-second solve is a complete morning ritual. The “Load Winning
  Demo” button gets a brand-new player to victory in one tap, so day-one never ends in a loss.
* **D7:** deterministic streaks with visible flair tiers (Initiate → Signal Runner → Threadbreaker →
  Grand Cipher) give a reason to return that survives a bad day; the archive lets lapsed players
  catch up on practice runs.
* **Social surface:** the one-click spoiler-free signal card turns every win into a comment on the
  post — free distribution inside the subreddit, and a prompt for the next player.
* **Moderator value:** daily posts are one menu click (or a scheduler task), telemetry is built in,
  and the heatmap gives the community a shared artefact to discuss.
* **Roadmap:** 30 boards shipped, seasonal board sets, per-subreddit leaderboards, and “vault of the
  week” recaps — all additive to the same deterministic engine.

---

## 4. Known limitations (stated honestly)

* Flair is a subreddit capability: if user flair is disabled the game still records streaks and says so.
* Comment posting requires post context; in local mode the card is staged locally with a preview permalink.
* Devvit Web endpoints are serverless (≤30 s, one request/response) — no websockets, which is why
  telemetry is refreshed per probe rather than streamed.
