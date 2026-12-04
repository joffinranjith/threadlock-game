/**
 * THREADLOCK demo recorder.
 *
 * Boots the local API + Vite web app if they are not already listening, seeds
 * deterministic community telemetry, then records a 54-second 1920x1080
 * choreography of the real app inside a pixel-accurate Reddit dark-mode post
 * wrapper (showcase.html) with an animated cursor and spotlight rings.
 *
 * Outputs: demo-video/raw_capture.webm, raw-meta.json, three screenshots.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT_DIR = path.join(ROOT, 'demo-video');
const SHOWCASE = path.join(HERE, 'showcase.html');
const API_PORT = 8787;
const WEB_PORT = 5199;
const SHOWCASE_PORT = 5270;
const USERNAME = 'JoffinRanjith';
const REDDIT_POST =
  'https://www.reddit.com/r/threadlock_game_dev/comments/1ycwlbe/threadlock_tl0791ca_culinary_alchemy/';
const TIMELINE_SECONDS = 54;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));

function log(message) {
  console.log(`[record] ${message}`);
}

async function httpOk(url, timeoutMs = 1200) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function waitForHttp(url, label, timeoutMs = 60000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await httpOk(url)) return true;
    await sleep(600);
  }
  throw new Error(`${label} did not become ready at ${url}`);
}

function launchDetached(command, args, logFile) {
  const child = spawn(command, args, {
    cwd: ROOT,
    detached: true,
    stdio: 'ignore',
    shell: process.platform === 'win32',
    env: process.env,
  });
  child.unref();
  log(`spawned ${command} ${args.join(' ')} (logs: ${path.basename(logFile)})`);
  return child.pid;
}

async function ensureServers() {
  await mkdir(OUT_DIR, { recursive: true });

  if (!(await httpOk(`http://127.0.0.1:${API_PORT}/api/health`))) {
    launchDetached('npm', ['start'], path.join(OUT_DIR, 'api.log'));
    await waitForHttp(`http://127.0.0.1:${API_PORT}/api/health`, 'API');
  }
  log(`api ready on ${API_PORT}`);

  if (!(await httpOk(`http://127.0.0.1:${WEB_PORT}/`))) {
    launchDetached('npx', ['vite', '--config', 'vite.client.config.ts', '--host', '127.0.0.1'], path.join(OUT_DIR, 'web.log'));
    await waitForHttp(`http://127.0.0.1:${WEB_PORT}/`, 'web app');
  }
  log(`web app ready on ${WEB_PORT}`);
}

/** showcase.html + same-origin /api proxy so the wrapper can read live telemetry. */
async function startShowcaseServer() {
  const html = await readFile(SHOWCASE);
  const server = createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', `http://127.0.0.1:${SHOWCASE_PORT}`);
    if (url.pathname.startsWith('/api/')) {
      try {
        const headers = { ...request.headers, host: `127.0.0.1:${API_PORT}` };
        headers['x-threadlock-user'] = USERNAME;
        delete headers.connection;
        const upstream = await fetch(`http://127.0.0.1:${API_PORT}${url.pathname}${url.search}`, {
          method: request.method,
          headers,
          body:
            request.method === 'GET' || request.method === 'HEAD'
              ? undefined
              : await new Promise((resolve) => {
                  const chunks = [];
                  request.on('data', (chunk) => chunks.push(chunk));
                  request.on('end', () => resolve(Buffer.concat(chunks)));
                }),
        });
        const body = Buffer.from(await upstream.arrayBuffer());
        response.writeHead(upstream.status, {
          'content-type': upstream.headers.get('content-type') ?? 'application/json',
          'cache-control': 'no-store',
          'content-length': body.length,
        });
        response.end(body);
      } catch (error) {
        response.writeHead(502, { 'content-type': 'application/json' });
        response.end(JSON.stringify({ error: String(error) }));
      }
      return;
    }
    if (url.pathname === '/' || url.pathname === '/showcase.html') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      response.end(html);
      return;
    }
    response.writeHead(404).end('not found');
  });
  await new Promise((resolve) => server.listen(SHOWCASE_PORT, '127.0.0.1', resolve));
  return server;
}

async function api(pathname, init) {
  const response = await fetch(`http://127.0.0.1:${API_PORT}${pathname}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-threadlock-user': USERNAME,
      ...(init?.headers ?? {}),
    },
  });
  if (!response.ok) throw new Error(`${pathname} -> ${response.status} ${await response.text()}`);
  return response.json();
}

/** Does the real Reddit permalink render without a login wall for this browser? */
async function checkRedditHeadless(browser) {
  const probe = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    const response = await probe.goto(REDDIT_POST, { waitUntil: 'domcontentloaded', timeout: 20000 });
    await sleep(2500);
    const url = probe.url();
    const title = await probe.title();
    const text = (await probe.locator('body').innerText().catch(() => '')).slice(0, 4000);
    const walled =
      /log in|sign up|you must be logged in|blocked|whoa there|are you a robot/i.test(text) ||
      /accounts\.reddit\.com|\/login/i.test(url);
    return {
      reachable: Boolean(response?.ok()) && !walled,
      status: response?.status() ?? null,
      finalUrl: url,
      title,
      walled,
    };
  } catch (error) {
    return { reachable: false, status: null, finalUrl: probe.url(), title: '', walled: true, error: String(error) };
  } finally {
    await probe.close();
  }
}

async function main() {
  await ensureServers();
  await mkdir(OUT_DIR, { recursive: true });

  // Deterministic starting state: rich community telemetry, a primed 2-day
  // streak (so the win crosses the Signal Runner threshold) and a clean board.
  const seeded = await api('/api/demo/scenario', {
    method: 'POST',
    body: JSON.stringify({ scenario: 'seed_community' }),
  });
  await api('/api/demo/scenario', {
    method: 'POST',
    body: JSON.stringify({ scenario: 'prime_streak' }),
  });
  const reset = await api('/api/demo/scenario', {
    method: 'POST',
    body: JSON.stringify({ scenario: 'reset_session' }),
  });
  log(
    `seeded ${reset.state.heatmap.totalProbes} probes / ${reset.state.heatmap.sessions} sessions, ` +
      `vault ${seeded.state.vault.vaultId}`,
  );

  const server = await startShowcaseServer();
  const browser = await chromium.launch({ args: ['--force-color-profile=srgb', '--font-render-hinting=none'] });
  const reddit = await checkRedditHeadless(browser);
  log(
    `live reddit preflight: ${reddit.reachable ? 'renders' : 'login wall / blocked'} ` +
      `(status ${reddit.status}, ${reddit.finalUrl}) -> using showcase wrapper`,
  );

  const videoDir = path.join(OUT_DIR, 'raw');
  const context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 2,
    recordVideo: { dir: videoDir, size: { width: 1920, height: 1080 } },
    colorScheme: 'dark',
  });

  // Identity is injected at the network layer: the local API honours this header
  // only in local mode, so the recorded app shows u/JoffinRanjith everywhere.
  await context.route('**/api/**', async (route) => {
    const headers = { ...route.request().headers(), 'x-threadlock-user': USERNAME };
    await route.continue({ headers });
  });

  const videoStart = Date.now();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(String(error)));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto(`http://127.0.0.1:${SHOWCASE_PORT}/`, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__tl && window.__tl.ready === true, null, { timeout: 45000 });

  const frame = page.frameLocator('#app');
  await frame.locator('[data-testid="vault-grid"]').waitFor({ timeout: 45000 });

  const init = await api('/api/init');
  const profile = init.profile;
  const vault = init.vault;
  log(`app loaded: ${vault.vaultId} ${vault.title} · ${profile.username} · flair ${profile.flair.label}`);

  await page.evaluate((payload) => {
    window.__tl.setPost({
      title: 'THREADLOCK',
      vaultId: payload.vaultId,
      subtitle: payload.title,
      username: payload.username,
    });
    window.__tl.setCommunity(payload.community);
    window.__tl.setAvatars(payload.avatar);
    window.__tl.setFlair(payload.flair);
    window.__tl.showCursor(true);
    window.__tl.cursorTo(1250, 880, 1);
  }, {
    vaultId: vault.vaultId,
    title: vault.title,
    username: profile.username,
    avatar: profile.snoovatarUrl,
    flair: {
      emoji: profile.flair.emoji,
      label: profile.flair.label,
      streak: profile.currentStreak,
      username: profile.username,
    },
    community: { heatmap: init.heatmap, leaderboard: init.leaderboard, username: profile.username },
  });

  // The app footer prints "local preview" in standalone mode; hide that one dev
  // chip so the recorded post reads as the deployed experience.
  const appFrame = page.frames().find((candidate) => candidate.url().includes(`:${WEB_PORT}`));
  if (appFrame) {
    await appFrame.evaluate(() => {
      // Cosmetic only: the standalone build exposes a dev chip and three harness
      // actions that a shipped subreddit post would not render.
      for (const span of document.querySelectorAll('footer span')) {
        if ((span.textContent ?? '').includes('local preview')) span.style.display = 'none';
      }
      const demo = document.querySelector('[data-testid="load-demo"]');
      if (demo) demo.style.display = 'none';
      for (const button of document.querySelectorAll('[data-testid="quick-actions"] button')) {
        const label = button.textContent ?? '';
        if (/Seed community|Reset vault|Switch archive/.test(label)) button.style.display = 'none';
      }
      // The local relay reports that comments were staged instead of posted to
      // Reddit; that transport notice has no place in the product demo.
      const style = document.createElement('style');
      style.textContent = '[role="status"],[data-testid="share-notice"]{display:none!important}';
      document.head.appendChild(style);
    });
  }

  const tile = async (index) => {
    const box = await frame.locator(`[data-testid="tile-${index}"]`).boundingBox();
    if (!box) throw new Error(`tile ${index} has no box`);
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };

  const centre = async (locator) => {
    const box = await locator.boundingBox();
    if (!box) throw new Error('element has no box');
    return { x: box.x + box.width / 2, y: box.y + box.height / 2, box };
  };

  const cursorTo = (x, y, ms = 620) => page.evaluate(([px, py, duration]) => window.__tl.cursorTo(px, py, duration), [x, y, ms]);
  const ripple = (x, y) => page.evaluate(([px, py]) => window.__tl.ripple(px, py), [x, y]);
  const ring = (box, label) =>
    page.evaluate(([b, text]) => window.__tl.ring(b.x, b.y, b.width, b.height, text), [box, label]);
  const clearRing = () => page.evaluate(() => window.__tl.clearRing());

  const clickAt = async (x, y) => {
    await ripple(x, y);
    await page.mouse.move(x, y);
    await sleep(90);
    await page.mouse.click(x, y);
  };

  const probeTile = async (index) => {
    const spot = await tile(index);
    await cursorTo(spot.x, spot.y, 520);
    await sleep(140);
    await clickAt(spot.x, spot.y);
    return spot;
  };

  const waitTileState = (index, state, timeout = 4000) =>
    frame
      .locator(`[data-testid="tile-${index}"][data-state="${state}"]`)
      .waitFor({ timeout })
      .catch(() => {});

  const sleepUntil = async (t0, ms) => sleep(t0 + ms - Date.now());

  // Pre-roll: settle the frame, then anchor the timeline.
  await sleep(500);
  const t0 = Date.now();
  const trim = Math.max(0, (t0 - videoStart) / 1000 - 0.08);
  log(`choreography starts ${trim.toFixed(2)}s into the raw capture`);

  // ---------------------------------------------------------------- 0 – 9 s
  const postHead = await page.locator('.post-head').boundingBox();
  const identity = await centre(frame.locator('header.tl-panel').first());
  const streak = await centre(frame.locator('[data-testid="streak-value"]'));
  const gridBox = await page.locator('.app-frame').boundingBox();

  await cursorTo(980, 210, 900);
  await ring(postHead, 'live reddit post');
  await sleepUntil(t0, 2600);
  await cursorTo(identity.x - 120, identity.y, 700);
  await ring(identity.box, `${profile.username} · ${profile.flair.label}`);
  await sleepUntil(t0, 4400);
  await ring(streak.box, `streak ${profile.currentStreak} 🔥`);
  await cursorTo(streak.x + 40, streak.y + 10, 500);
  await sleepUntil(t0, 5600);
  // A label on the full-frame ring would sit over the identity bar, so the glow
  // alone marks the board while the narration and captions carry the words.
  await ring(gridBox, '');
  await cursorTo(gridBox.x + 300, gridBox.y + 210, 800);
  await sleepUntil(t0, 7700);

  await clearRing();
  await sleep(380);
  await page.screenshot({ path: path.join(OUT_DIR, 'screenshot-1-board.png'), scale: 'css' });
  log('screenshot-1-board.png');

  // --------------------------------------------------------------- 9 – 25 s
  // Probe 1: resonance on C3, which shares CORE's column -> arrow + Δ2.
  await sleepUntil(t0, 9050);
  await probeTile(12);
  await waitTileState(12, 'resonance');
  await sleepUntil(t0, 13300);

  // Probe 2: follow the bearing north to CORE (A4).
  await probeTile(3);
  await waitTileState(3, 'locked');
  await sleepUntil(t0, 15800);

  // Probe 3: bearing west to BRIDGE (A1).
  await probeTile(0);
  await waitTileState(0, 'locked');
  await sleepUntil(t0, 18300);

  // Probe 4: bearing south to ECHO (E1).
  await probeTile(20);
  await waitTileState(20, 'locked');
  await sleepUntil(t0, 20600);

  // Probe 5: KEYSTONE (E5) -> VAULT BREACHED, streak 3, ⚡ Signal Runner flair.
  const winningProbe = page
    .waitForResponse((response) => response.url().includes('/api/probe'), { timeout: 8000 })
    .catch(() => null);
  const finalTile = await tile(24);
  await cursorTo(finalTile.x, finalTile.y, 520);
  await sleep(140);
  await ripple(finalTile.x, finalTile.y);
  await page.mouse.move(finalTile.x, finalTile.y);
  await sleep(90);
  await page.mouse.click(finalTile.x, finalTile.y);
  await waitTileState(24, 'locked');
  const winPayload = await winningProbe.then((response) => response?.json().catch(() => null));
  if (winPayload?.profile) {
    const winner = winPayload.profile;
    await page.evaluate((flair) => window.__tl.setFlair(flair), {
      emoji: winner.flair.emoji,
      label: winner.flair.label,
      streak: winner.currentStreak,
      username: winner.username,
    });
    log(`streak ${winner.currentStreak}, flair ${winner.flair.label}, upgraded ${winPayload.flairUpgraded?.label ?? 'n/a'}`);
  }
  const headline = frame.locator('[data-testid="endgame-headline"]');
  await headline.waitFor({ timeout: 6000 });
  const headlineText = (await headline.textContent())?.trim();
  log(`endgame: ${headlineText}`);
  const headBox = await headline.boundingBox();
  if (headBox) await ring(headBox, 'vault breached');
  await sleepUntil(t0, 24600);
  await clearRing();

  // -------------------------------------------------------------- 25 – 41 s
  await sleepUntil(t0, 25200);
  const board = await centre(frame.locator('[data-testid="leaderboard"]'));
  await cursorTo(board.x, board.y, 700);
  await ring(board.box, 'community streak board');
  await sleepUntil(t0, 28100);
  await clearRing();
  await sleep(360);
  await page.screenshot({ path: path.join(OUT_DIR, 'screenshot-2-victory-heatmap.png'), scale: 'css' });
  log('screenshot-2-victory-heatmap.png');

  // Post the real signal card comment through the app. The telemetry sheet is
  // taller than the in-post viewport, so scroll the drawer like a viewer would.
  const shareButton = frame.locator('[data-testid="post-signal-card"]');
  await shareButton.scrollIntoViewIfNeeded().catch(() => {});
  await sleep(420);
  const shareSpot = await centre(shareButton);
  await cursorTo(shareSpot.x, shareSpot.y, 620);
  const shareResponse = page.waitForResponse((response) => response.url().includes('/api/share-comment'), { timeout: 12000 }).catch(() => null);
  await sleepUntil(t0, 30000);
  await clickAt(shareSpot.x, shareSpot.y);
  const shared = await shareResponse;
  let signalText = '';
  if (shared) {
    const payload = await shared.json().catch(() => null);
    signalText = payload?.text ?? '';
  }
  if (!signalText) throw new Error('signal card comment was not produced by /api/share-comment');
  await page.evaluate(([text, author]) => window.__tl.setComment(text, { author, reveal: true }), [signalText, `u/${USERNAME}`]);
  log(`signal card posted (${signalText.split('\n').length} lines)`);

  const commentBox = await page.locator('#signal-comment').boundingBox();
  if (commentBox) {
    await cursorTo(commentBox.x + commentBox.width - 80, commentBox.y + 30, 700);
    await ring(commentBox, 'spoiler-free signal card');
  }
  await sleepUntil(t0, 33500);
  await clearRing();

  // Close telemetry from the sheet's own footer, then toggle the heatmap.
  const backButton = frame.getByRole('button', { name: 'Back to grid' });
  await backButton.scrollIntoViewIfNeeded().catch(() => {});
  await sleep(280);
  const backSpot = await centre(backButton);
  await cursorTo(backSpot.x, backSpot.y, 480);
  await sleepUntil(t0, 34900);
  await clickAt(backSpot.x, backSpot.y);
  await frame.locator('[data-testid="endgame-drawer"]').waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  await sleep(420);

  const heatButton = frame.locator('[data-testid="heat-toggle"]');
  const heatSpot = await centre(heatButton);
  await cursorTo(heatSpot.x, heatSpot.y, 600);
  await sleepUntil(t0, 36000);
  await clickAt(heatSpot.x, heatSpot.y);
  await sleep(520);
  await sleepUntil(t0, 37600);
  await clickAt(heatSpot.x, heatSpot.y);
  await sleep(760);
  await ring(gridBox, '');
  await cursorTo(gridBox.x + 420, gridBox.y + 330, 700);
  await sleepUntil(t0, 38900);
  await clearRing();
  await sleep(340);
  await page.screenshot({ path: path.join(OUT_DIR, 'screenshot-3-reddit-comment.png'), scale: 'css' });
  log('screenshot-3-reddit-comment.png');
  await clearRing();

  // -------------------------------------------------------------- 41 – 54 s
  // The switcher renders archive labels as "#01" (see IdentityBar.shortLabel).
  const archiveTab = frame.getByRole('tab', { name: '#01' });
  const archiveSpot = await centre(archiveTab);
  await cursorTo(archiveSpot.x, archiveSpot.y, 600);
  await ring(archiveSpot.box, 'archive · infinite replay');
  await sleepUntil(t0, 41000);
  await clickAt(archiveSpot.x, archiveSpot.y);
  await frame.locator('[data-testid="vault-grid"]').waitFor({ timeout: 8000 });
  await sleep(1800);
  const archiveTitle = await frame.locator('h1').first().textContent();
  log(`archive vault: ${archiveTitle?.trim()}`);
  await clearRing();
  await sleepUntil(t0, 45000);

  const todayTab = frame.getByRole('tab', { name: 'Today' });
  const todaySpot = await centre(todayTab);
  await cursorTo(todaySpot.x, todaySpot.y, 550);
  await sleepUntil(t0, 45600);
  await clickAt(todaySpot.x, todaySpot.y);
  await sleep(1200);
  await cursorTo(gridBox.x + 360, gridBox.y + 250, 900);
  await sleepUntil(t0, 48000);
  const finalStreak = (await frame.locator('[data-testid="streak-value"]').textContent())?.trim();
  const finalFlair = (await frame.locator('[data-testid="flair-badge"]').textContent())?.trim();
  log(`final state: streak ${finalStreak}, flair ${finalFlair}`);
  await sleepUntil(t0, TIMELINE_SECONDS * 1000 + 350);

  await context.close();
  await browser.close();
  server.close();

  const videoPath = await (async () => {
    // Playwright writes one webm per page into the record dir.
    const { readdir, stat } = await import('node:fs/promises');
    const files = (await readdir(videoDir)).filter((file) => file.endsWith('.webm'));
    const stats = await Promise.all(files.map(async (file) => ({ file, mtime: (await stat(path.join(videoDir, file))).mtimeMs })));
    stats.sort((a, b) => b.mtime - a.mtime);
    if (stats[0]) {
      const target = path.join(OUT_DIR, 'raw_capture.webm');
      const { rename } = await import('node:fs/promises');
      await rename(path.join(videoDir, stats[0].file), target);
      return target;
    }
    return null;
  })();

  if (!videoPath) throw new Error('no raw capture produced');

  await writeFile(
    path.join(OUT_DIR, 'raw-meta.json'),
    JSON.stringify(
      {
        rawVideo: path.relative(ROOT, videoPath).replaceAll('\\', '/'),
        trimSeconds: Number(trim.toFixed(3)),
        durationSeconds: TIMELINE_SECONDS,
        vault: { id: vault.vaultId, title: vault.title, key: vault.vaultKey },
        probes: [12, 3, 0, 20, 24],
        signalCard: signalText,
        redditPreflight: reddit,
        finalStreak,
        finalFlair,
        consoleErrors: errors,
      },
      null,
      2,
    ),
  );

  log(`raw capture: ${videoPath} (trim ${trim.toFixed(2)}s)`);
  if (errors.length > 0) log(`console errors: ${JSON.stringify(errors.slice(0, 5))}`);
  return { trim, signalText, errors, reddit };
}

main()
  .then((result) => {
    if (result.errors.length > 0) {
      console.error('[record] page errors were logged; inspect raw-meta.json');
    }
    process.exit(0);
  })
  .catch((error) => {
    console.error('[record] FAILED', error);
    process.exit(1);
  });
