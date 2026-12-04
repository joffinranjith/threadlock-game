/**
 * THREADLOCK demo mastering.
 *
 * Takes the raw 1080p screen capture, the 54 s neural voiceover and the caption
 * timeline, then burns in chapter pills + caption pills (rendered as transparent
 * overlays in Chromium so the typography matches the product), lays a low-volume
 * ambient tech pulse under the narration and encodes the final H.264 MP4.
 */

import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT_DIR = path.join(ROOT, 'demo-video');
const OVERLAY_DIR = path.join(OUT_DIR, 'overlays');

const ffmpeg = require('ffmpeg-static');
const ffprobe = require('ffprobe-static').path;

function log(message) {
  console.log(`[master] ${message}`);
}

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(args[0], args.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => {
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`command failed (${code}):\n${stderr.slice(-4000)}`));
    });
  });
}

async function probe(file) {
  const { stdout } = await run([
    ffprobe,
    '-v',
    'error',
    '-show_entries',
    'format=duration,size:stream=codec_type,width,height,r_frame_rate,codec_name',
    '-of',
    'json',
    file,
  ]);
  return JSON.parse(stdout);
}

/* -------------------------------------------------------------------------- */
/* Overlay rendering                                                          */
/* -------------------------------------------------------------------------- */

const OVERLAY_HTML = (chapter, caption) => `<!doctype html>
<html><head><meta charset="utf-8"><style>
  html, body { margin:0; padding:0; background:transparent; width:1920px; height:1080px; overflow:hidden;
    font-family:"Segoe UI Variable Display","Segoe UI",Inter,system-ui,sans-serif; }
  .wrap { position:absolute; inset:0; }
  .chapter {
    position:absolute; left:38px; top:94px; display:inline-flex; align-items:center; gap:11px;
    max-width:250px; padding:10px 16px 11px 14px; border-radius:12px;
    background:rgba(8,12,18,0.9); border:1px solid rgba(255,106,51,0.5);
    box-shadow:0 12px 34px -14px rgba(255,69,0,0.7), inset 0 0 24px rgba(255,69,0,0.08);
    color:#ffd9c9; text-transform:uppercase;
  }
  .chapter .num { color:#ff6a33; font-family:"JetBrains Mono",Consolas,monospace; font-size:21px;
    font-weight:700; line-height:1; letter-spacing:-0.02em; }
  .chapter .label { font-size:11px; font-weight:700; letter-spacing:0.12em; line-height:1.3; color:#ffd9c9;
    max-width:186px; }
  .chapter .sep { width:1px; align-self:stretch; background:rgba(255,106,51,0.35); }
  .chapter .bar { position:absolute; left:0; top:10px; bottom:11px; width:3px; border-radius:0 3px 3px 0;
    background:linear-gradient(180deg,#ff4500,#f59e0b); }
  .caption-wrap { position:absolute; left:0; right:0; bottom:26px; display:flex; justify-content:center; }
  .caption {
    max-width:1240px; padding:14px 26px 15px; border-radius:16px;
    background:rgba(5,8,13,0.82); border:1px solid rgba(148,163,184,0.18);
    box-shadow:0 18px 50px -18px rgba(0,0,0,0.95), inset 0 1px 0 rgba(255,255,255,0.06);
    color:#ffffff; font-size:27px; font-weight:650; line-height:1.28; letter-spacing:-0.2px;
    text-align:center; text-wrap:balance;
    text-shadow:0 2px 10px rgba(0,0,0,0.55);
  }
  .caption em { font-style:normal; color:#ff9a6b; }
</style></head>
<body><div class="wrap">
  ${chapter ? `<div class="chapter"><span class="bar"></span><span class="num">${chapter.num}</span><span class="sep"></span><span class="label">${chapter.label}</span></div>` : ''}
  ${caption ? `<div class="caption-wrap"><div class="caption">${caption}</div></div>` : ''}
</div></body></html>`;

const escapeHtml = (text) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function renderOverlays(timeline, duration) {
  await rm(OVERLAY_DIR, { recursive: true, force: true });
  await mkdir(OVERLAY_DIR, { recursive: true });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });

  const chapters = timeline.scenes.map((scene, index) => {
    const [num, ...rest] = String(scene.chapter).split('·');
    return {
      id: index,
      html: { num: (num ?? '').trim(), label: escapeHtml(rest.join('·').trim()) },
      start: scene.start,
      end: index === timeline.scenes.length - 1 ? duration : scene.end,
      file: path.join(OVERLAY_DIR, `chapter-${index}.png`),
    };
  });

  for (const chapter of chapters) {
    await page.setContent(OVERLAY_HTML(chapter.html, ''), { waitUntil: 'load' });
    await page.screenshot({ path: chapter.file, omitBackground: true });
  }

  const cues = timeline.cues.map((cue, index) => {
    const next = timeline.cues[index + 1];
    const end = next ? Math.min(cue.end + 0.65, next.start - 0.04) : Math.min(duration - 0.25, cue.end + 0.9);
    return { ...cue, end: Math.max(cue.end, end), file: path.join(OVERLAY_DIR, `cue-${index}.png`) };
  });

  for (const cue of cues) {
    await page.setContent(OVERLAY_HTML('', escapeHtml(cue.text)), { waitUntil: 'load' });
    await page.screenshot({ path: cue.file, omitBackground: true });
  }

  await browser.close();
  log(`${chapters.length} chapter overlays, ${cues.length} caption overlays`);
  return { chapters, cues };
}

/* -------------------------------------------------------------------------- */
/* Encode                                                                     */
/* -------------------------------------------------------------------------- */

function buildCommand({ rawVideo, trim, duration, chapters, cues, output }) {
  const args = [
    '-y',
    '-ss',
    trim.toFixed(3),
    '-t',
    (duration + 0.6).toFixed(3),
    '-i',
    rawVideo,
    '-i',
    path.join(OUT_DIR, 'voiceover.mp3'),
    '-f',
    'lavfi',
    '-t',
    duration.toFixed(3),
    '-i',
    `aevalsrc=0.05*sin(2*PI*55*t)*(0.55+0.45*sin(2*PI*0.22*t))+0.02*sin(2*PI*110*t)*(0.5+0.5*sin(2*PI*0.13*t)):s=48000:c=stereo`,
  ];

  // Overlay inputs: chapters first, then caption cues.
  for (const chapter of chapters) args.push('-i', chapter.file);
  for (const cue of cues) args.push('-i', cue.file);

  const filters = [
    `[0:v]scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,setsar=1,` +
      `tpad=stop_mode=clone:stop_duration=2,trim=duration=${duration.toFixed(3)},setpts=PTS-STARTPTS[vbase]`,
    `[1:a]afade=t=in:st=0:d=0.35,afade=t=out:st=${(duration - 1.1).toFixed(2)}:d=1.1[voice]`,
    `[2:a]lowpass=f=240,volume=0.055,afade=t=in:st=0:d=1.4,` +
      `afade=t=out:st=${(duration - 1.6).toFixed(2)}:d=1.6[ambient]`,
    `[voice][ambient]amix=inputs=2:duration=longest:normalize=0,loudnorm=I=-15:TP=-1.5:LRA=11,` +
      `alimiter=limit=0.94[aout]`,
  ];

  let lastVideo = 'vbase';
  let inputIndex = 3;
  chapters.forEach((chapter, index) => {
    const out = `vchap${index}`;
    filters.push(
      `[${lastVideo}][${inputIndex}:v]overlay=0:0:enable='between(t,${chapter.start.toFixed(3)},${chapter.end.toFixed(3)})'[${out}]`,
    );
    lastVideo = out;
    inputIndex += 1;
  });
  cues.forEach((cue, index) => {
    const out = `vcue${index}`;
    filters.push(
      `[${lastVideo}][${inputIndex}:v]overlay=0:0:enable='between(t,${cue.start.toFixed(3)},${cue.end.toFixed(3)})'[${out}]`,
    );
    lastVideo = out;
    inputIndex += 1;
  });

  args.push(
    '-filter_complex',
    filters.join(';'),
    '-map',
    `[${lastVideo}]`,
    '-map',
    '[aout]',
    '-c:v',
    'libx264',
    '-preset',
    'medium',
    '-crf',
    '18',
    '-pix_fmt',
    'yuv420p',
    '-profile:v',
    'high',
    '-level',
    '4.2',
    '-r',
    '30',
    '-g',
    '60',
    '-c:a',
    'aac',
    '-b:a',
    '192k',
    '-ar',
    '48000',
    '-ac',
    '2',
    '-movflags',
    '+faststart',
    '-t',
    duration.toFixed(3),
    output,
  );

  return args;
}

async function main() {
  const rawMeta = JSON.parse(await readFile(path.join(OUT_DIR, 'raw-meta.json'), 'utf8'));
  const timeline = JSON.parse(await readFile(path.join(OUT_DIR, 'timeline.json'), 'utf8'));
  const rawVideo = path.join(ROOT, rawMeta.rawVideo);

  const rawInfo = await probe(rawVideo);
  log(`raw: ${JSON.stringify(rawInfo.streams?.[0] ?? {})} duration ${rawInfo.format.duration}s`);

  const duration = Number(timeline.duration);
  const trim = Number(rawMeta.trimSeconds);
  if (Number(rawInfo.format.duration) - trim < duration - 0.3) {
    log(`WARNING: raw capture only ${(Number(rawInfo.format.duration) - trim).toFixed(2)}s after trim`);
  }

  const { chapters, cues } = await renderOverlays(timeline, duration);
  const output = path.join(OUT_DIR, 'THREADLOCK_Demo_54s.mp4');
  const args = buildCommand({ rawVideo, trim, duration, chapters, cues, output });
  await writeFile(path.join(OUT_DIR, 'ffmpeg-command.txt'), `${ffmpeg} ${args.join(' ')}\n`);
  log('encoding final cut…');
  const started = Date.now();
  await run([ffmpeg, ...args]);
  log(`encoded in ${((Date.now() - started) / 1000).toFixed(1)}s -> ${output}`);

  const info = await probe(output);
  const video = info.streams.find((stream) => stream.codec_type === 'video');
  const audio = info.streams.find((stream) => stream.codec_type === 'audio');
  if (!video || !audio) throw new Error('final cut is missing a video or audio stream');
  if (video.width !== 1920 || video.height !== 1080) throw new Error(`unexpected size ${video.width}x${video.height}`);
  const finalDuration = Number(info.format.duration);
  if (!(finalDuration < 58)) throw new Error(`final duration ${finalDuration}s is not under 58s`);
  log(
    `final: ${video.codec_name} ${video.width}x${video.height} @${video.r_frame_rate} · ` +
      `${audio.codec_name} ${audio.sample_rate ?? ''} · ${finalDuration.toFixed(2)}s · ` +
      `${(Number(info.format.size) / 1_048_576).toFixed(1)} MB`,
  );

  return { output, duration: finalDuration, video, audio };
}

main()
  .then(({ output, duration }) => {
    log(`done: ${path.relative(ROOT, output).replaceAll('\\', '/')} (${duration.toFixed(2)}s)`);
    process.exit(0);
  })
  .catch((error) => {
    console.error('[master] FAILED', error);
    process.exit(1);
  });
