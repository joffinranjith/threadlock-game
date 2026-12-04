/**
 * Spoiler-free signal card builder.
 *
 * The card is deliberately built from a fixed vocabulary so it can never leak a
 * target coordinate (A1..E5) or a target word. The test suite enforces both.
 */

import { MAX_PROBES } from './types';
import type { SignalCardInput } from './types';

const RULE = '━━━━━━━━━━━━━━━━━━━━';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const minutes = Math.floor(safe / 60);
  const seconds = safe % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

export function probeBar(used: number, max: number = MAX_PROBES): string {
  const safeMax = Math.max(1, max);
  const filled = Math.max(0, Math.min(safeMax, Math.round(used)));
  return `${'█'.repeat(filled)}${'░'.repeat(safeMax - filled)}`;
}

export function ordinalPercent(percentile: number): number {
  const clamped = Math.max(1, Math.min(100, Math.round(percentile)));
  return Math.max(1, Math.min(100, clamped));
}

export function buildSignalCard(input: SignalCardInput): string {
  const result =
    input.status === 'WON'
      ? '🔓 VAULT BREACHED'
      : input.status === 'LOST'
        ? '🔒 VAULT SEALED'
        : '⏳ SIGNAL IN PROGRESS';

  const streakLine =
    input.streak > 0 ? `🔥 ${input.streak} DAY${input.streak === 1 ? '' : 'S'}` : '— NO CHAIN YET';

  const standing = `BEATS ${ordinalPercent(input.percentile)}% OF r/${input.subreddit}`;

  return [
    '🛰️ THREADLOCK — SIGNAL CARD',
    RULE,
    `VAULT    ${input.vaultId}`,
    `RESULT   ${result}`,
    `PROBES   ${input.probesUsed}/${input.maxProbes}  ${probeBar(input.probesUsed, input.maxProbes)}`,
    `LOCKS    ${input.locks}/${input.targetCount}`,
    `TIME     ${formatDuration(input.solveSeconds)}`,
    `STREAK   ${streakLine}`,
    `STANDING ${standing}`,
    RULE,
    'No coordinates. No words. Just proof.',
    `▶ Play today’s vault in r/${input.subreddit}`,
  ].join('\n');
}
