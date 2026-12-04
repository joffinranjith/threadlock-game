/**
 * Automated gate for the demo deliverable.
 *
 * Confirms the MP4 exists, is 1920x1080 with both streams, runs 52–58 s, has no
 * black frames, and that the three Devpost screenshots are present and non-empty.
 */

import { spawn } from 'node:child_process';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const OUT_DIR = path.join(ROOT, 'demo-video');
const VIDEO = path.join(OUT_DIR, 'THREADLOCK_Demo_54s.mp4');
const FRAMES = ['05', '18', '32', '44', '52'];
const SHOTS = [
  'screenshot-1-board.png',
  'screenshot-2-victory-heatmap.png',
  'screenshot-3-reddit-comment.png',
];

const ffmpeg = require('ffmpeg-static');
const ffprobe = require('ffprobe-static').path;
const log = (message) => console.log(`[verify] ${message}`);
const failures = [];

function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(args[0], args.slice(1), { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => (stdout += chunk));
    child.stderr.on('data', (chunk) => (stderr += chunk));
    child.on('close', (code) => (code === 0 ? resolve({ stdout, stderr }) : reject(new Error(stderr.slice(-2000)))));
  });
}

async function main() {
  const info = JSON.parse(
    (
      await run([
        ffprobe,
        '-v',
        'error',
        '-show_entries',
        'format=duration,size,bit_rate:stream=codec_type,codec_name,width,height,r_frame_rate,pix_fmt',
        '-of',
        'json',
        VIDEO,
      ])
    ).stdout,
  );

  const video = info.streams.find((stream) => stream.codec_type === 'video');
  const audio = info.streams.find((stream) => stream.codec_type === 'audio');
  const duration = Number(info.format.duration);

  if (!video) failures.push('missing video stream');
  if (!audio) failures.push('missing audio stream');
  if (video && (video.width !== 1920 || video.height !== 1080)) {
    failures.push(`video is ${video.width}x${video.height}, expected 1920x1080`);
  }
  if (video && video.pix_fmt !== 'yuv420p') failures.push(`pix_fmt ${video.pix_fmt} is not yuv420p`);
  if (!(duration < 58)) failures.push(`duration ${duration}s is not below the 58s ceiling`);
  if (!(duration >= 52)) failures.push(`duration ${duration}s is shorter than the 52s floor`);

  log(
    `${path.basename(VIDEO)} · ${video?.width}x${video?.height} ${video?.codec_name}/${audio?.codec_name} · ` +
      `${duration.toFixed(2)}s · ${(Number(info.format.size) / 1_048_576).toFixed(1)} MB`,
  );

  // Loudness: make sure the mix is neither silent nor clipped.
  const loudness = (
    await run([ffmpeg, '-hide_banner', '-i', VIDEO, '-map', '0:a', '-af', 'volumedetect', '-f', 'null', '-'])
  ).stderr;
  const mean = Number(loudness.match(/mean_volume:\s*(-?[\d.]+) dB/)?.[1] ?? 'NaN');
  const peak = Number(loudness.match(/max_volume:\s*(-?[\d.]+) dB/)?.[1] ?? 'NaN');
  log(`audio mean ${mean} dB, peak ${peak} dB`);
  if (!Number.isFinite(mean) || mean < -40) failures.push(`audio mean volume too low (${mean} dB)`);
  if (Number.isFinite(peak) && peak > -0.5) failures.push(`audio peak clips (${peak} dB)`);

  // Black frames anywhere would mean a capture hole.
  const black = (
    await run([ffmpeg, '-hide_banner', '-i', VIDEO, '-vf', 'blackdetect=d=0.2:pix_th=0.06', '-an', '-f', 'null', '-'])
  ).stderr;
  const blackHits = [...black.matchAll(/black_start:([\d.]+) black_end:([\d.]+)/g)];
  log(`black intervals: ${blackHits.length}`);
  if (blackHits.length > 0) failures.push(`black frames at ${blackHits.map((hit) => hit[1]).join(', ')}s`);

  await mkdir(OUT_DIR, { recursive: true });
  for (const frame of FRAMES) {
    const target = path.join(OUT_DIR, `verify-${frame}s.png`);
    await run([ffmpeg, '-y', '-ss', frame, '-i', VIDEO, '-frames:v', '1', target, '-loglevel', 'error']);
    const size = (await stat(target)).size;
    if (size < 60_000) failures.push(`frame ${frame}s looks empty (${size} bytes)`);
    log(`frame ${frame}s -> ${path.basename(target)} (${(size / 1024).toFixed(0)} kB)`);
  }

  for (const shot of SHOTS) {
    const target = path.join(OUT_DIR, shot);
    try {
      const size = (await stat(target)).size;
      if (size < 60_000) failures.push(`${shot} is suspiciously small (${size} bytes)`);
      log(`${shot} ok (${(size / 1024).toFixed(0)} kB)`);
    } catch {
      failures.push(`${shot} is missing`);
    }
  }

  const report = {
    video: path.relative(ROOT, VIDEO).replaceAll('\\', '/'),
    duration: Number(duration.toFixed(3)),
    resolution: video ? `${video.width}x${video.height}` : null,
    fps: video?.r_frame_rate ?? null,
    codecs: { video: video?.codec_name ?? null, audio: audio?.codec_name ?? null },
    meanVolumeDb: mean,
    peakVolumeDb: peak,
    blackIntervals: blackHits.length,
    screenshots: SHOTS,
    frames: FRAMES.map((frame) => `demo-video/verify-${frame}s.png`),
    failures,
    passed: failures.length === 0,
  };
  await writeFile(path.join(OUT_DIR, 'verification.json'), `${JSON.stringify(report, null, 2)}\n`);

  if (failures.length > 0) {
    console.error(`[verify] FAILED\n${failures.map((failure) => `  - ${failure}`).join('\n')}`);
    return 1;
  }
  log('all checks passed');
  return 0;
}

main()
  .then((code) => process.exit(code))
  .catch((error) => {
    console.error('[verify] FAILED', error);
    process.exit(1);
  });
