import { DIRECTIONS, TIER_META } from '@shared/types';
import type { RecordedProbe, TileLabel } from '@shared/types';

export interface HintStripProps {
  readonly message: string;
  readonly lastProbe: RecordedProbe | null;
  readonly tile: TileLabel | null;
  readonly busy: boolean;
}

function probeChip(probe: RecordedProbe, tile: TileLabel | null) {
  if (probe.outcome === 'LOCKED') {
    const tier = probe.tier ? TIER_META[probe.tier].badge : 'TARGET';
    return `🔒 ${tier}`;
  }
  if (probe.outcome === 'RESONANCE') {
    const vector = probe.direction ? DIRECTIONS[probe.direction] : null;
    return `📡 ${vector?.symbol ?? '↑'} Δ${probe.distance ?? 0}`;
  }
  return `🌑 static${tile ? ` · ${tile.coordinate}` : ''}`;
}

/** Compact two-line deduction strip (~30px) sitting directly above the grid. */
export function HintStrip({ message, lastProbe, tile, busy }: HintStripProps) {
  return (
    <section
      className="tl-panel relative flex min-h-[30px] items-center gap-1.5 overflow-hidden px-2 py-1"
      aria-live="polite"
      aria-label="Tactical deduction hint"
      data-testid="hint-strip"
    >
      <span
        className="absolute inset-y-0 left-0 w-[2px] bg-gradient-to-b from-ember to-signal"
        aria-hidden="true"
      />
      <span className="shrink-0 font-mono text-[7.5px] uppercase tracking-[0.14em] text-ink-faint">
        {busy ? 'Scan' : 'Signal'}
      </span>
      <p
        className="line-clamp-2 min-w-0 flex-1 text-[10px] leading-[1.25] text-ink-dim"
        data-testid="feedback"
      >
        {message}
      </p>
      {lastProbe ? (
        <span className="shrink-0 rounded-full border border-white/10 bg-obsidian/70 px-1.5 py-[1px] font-mono text-[8px] text-ink-dim">
          {probeChip(lastProbe, tile)}
        </span>
      ) : null}
    </section>
  );
}
