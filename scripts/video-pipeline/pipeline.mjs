/**
 * One-command demo pipeline: voiceover + captions -> 1080p capture -> master -> verify.
 *
 *   npm run build:video
 *
 * Idempotent and self-healing: each stage is re-run from scratch, and any stage
 * that fails stops the pipeline with the failing command's output.
 */

import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../..');
const ffmpeg = require('ffmpeg-static');
const ffprobe = require('ffprobe-static').path;

const PYTHON = process.platform === 'win32' ? ['py', '-3'] : ['python3'];

function stage(name) {
  console.log(`\n=== ${name} ===`);
}

function exec(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd: ROOT, stdio: 'inherit', ...options });
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`))));
  });
}

async function main() {
  stage('1/4 voiceover + captions');
  await exec(PYTHON[0], [
    ...PYTHON.slice(1),
    path.join(HERE, 'generate_audio.py'),
    '--ffmpeg',
    ffmpeg,
    '--ffprobe',
    ffprobe,
    '--out',
    path.join(ROOT, 'demo-video'),
  ]);

  stage('2/4 choreographed 1080p capture');
  await exec(process.execPath, [path.join(HERE, 'record_demo.mjs')]);

  stage('3/4 mastering (captions, chapters, mix, encode)');
  await exec(process.execPath, [path.join(HERE, 'master_video.mjs')]);

  stage('4/4 verification');
  await exec(process.execPath, [path.join(HERE, 'verify.mjs')]);

  console.log('\nDemo package ready: demo-video/THREADLOCK_Demo_54s.mp4 + 3 screenshots');
}

main().catch((error) => {
  console.error('\n[pipeline] FAILED', error.message);
  process.exit(1);
});
