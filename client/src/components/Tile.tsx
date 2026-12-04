import { DIRECTIONS, TIER_META } from '@shared/types';
import type { HeatmapTile, RecordedProbe, TileLabel } from '@shared/types';

export interface TileProps {
  readonly tile: TileLabel;
  readonly probe: RecordedProbe | null;
  readonly heat: HeatmapTile | null;
  readonly maxHeat: number;
  readonly showHeat: boolean;
  readonly disabled: boolean;
  readonly focused: boolean;
  readonly ripple: boolean;
  readonly animationDelayMs?: number;
  readonly onProbe: (index: number) => void;
  readonly onFocusTile: (index: number) => void;
}

function ariaLabel(tile: TileLabel, probe: RecordedProbe | null, heat: HeatmapTile | null, showHeat: boolean) {
  const heatNote = showHeat && heat ? `, probed by ${heat.percent}% of Redditors` : '';
  if (!probe) return `${tile.coordinate} ${tile.label}, cluster ${tile.cluster}, unprobed${heatNote}`;
  if (probe.outcome === 'LOCKED') {
    const tier = probe.tier ? TIER_META[probe.tier] : null;
    return `${tile.coordinate} ${tile.label}, locked ${tier?.badge ?? 'target'}${heatNote}`;
  }
  if (probe.outcome === 'RESONANCE') {
    const vector = probe.direction ? DIRECTIONS[probe.direction] : null;
    return `${tile.coordinate} ${tile.label}, resonance ${vector?.label ?? ''} distance ${probe.distance}${heatNote}`;
  }
  return `${tile.coordinate} ${tile.label}, eliminated static${heatNote}`;
}

export function Tile({
  tile,
  probe,
  heat,
  maxHeat,
  showHeat,
  disabled,
  focused,
  ripple,
  animationDelayMs,
  onProbe,
  onFocusTile,
}: TileProps) {
  const state = probe?.outcome === 'LOCKED'
    ? 'locked'
    : probe?.outcome === 'RESONANCE'
      ? 'resonance'
      : probe?.outcome === 'STATIC'
        ? 'static'
        : 'idle';

  const tier = probe?.tier ? TIER_META[probe.tier] : null;
  const vector = probe?.direction ? DIRECTIONS[probe.direction] : null;
  const heatWidth =
    heat && maxHeat > 0 && heat.percent > 0
      ? Math.min(100, Math.max(6, (heat.percent / maxHeat) * 100))
      : 0;

  return (
    <button
      type="button"
      className={[
        'tile',
        `tile--${state}`,
        focused ? 'tile--focused' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      data-tier={probe?.tier ?? undefined}
      data-testid={`tile-${tile.index}`}
      data-state={state}
      aria-label={ariaLabel(tile, probe, heat, showHeat)}
      aria-pressed={probe !== null}
      aria-disabled={disabled}
      disabled={disabled}
      onMouseDown={() => onFocusTile(tile.index)}
      onFocus={() => onFocusTile(tile.index)}
      onClick={() => onProbe(tile.index)}
      style={animationDelayMs !== undefined ? { animationDelay: `${animationDelayMs}ms` } : undefined}
    >
      <span className="tile__coord">{tile.coordinate}</span>

      {state === 'locked' && tier ? (
        <>
          <span className="tile__glyph" aria-hidden="true">
            {tier.glyph}
          </span>
          <span className="tile__label">{tile.label}</span>
          <span className="tile__badge">{tier.badge}</span>
          {probe?.direction && probe.distance !== null ? (
            <span className="tile__bearing">
              next {DIRECTIONS[probe.direction].symbol}
              {probe.distance}
            </span>
          ) : null}
        </>
      ) : null}

      {state === 'resonance' && vector ? (
        <>
          <span className="tile__arrow" aria-hidden="true">
            {vector.symbol}
          </span>
          <span className="tile__label">{tile.label}</span>
          <span className="tile__delta">Δ{probe?.distance ?? 0}</span>
        </>
      ) : null}

      {state === 'static' ? (
        <>
          <span className="tile__label">{tile.label}</span>
          <span className="tile__elim">ELIMINATED</span>
        </>
      ) : null}

      {state === 'idle' ? (
        <>
          <span className="tile__label">{tile.label}</span>
        </>
      ) : null}

      {showHeat && heat ? (
        <span className="tile__heat">
          <span className="tile__heat-track">
            <span className="tile__heat-fill" style={{ width: `${heatWidth}%` }} />
          </span>
          <span className="tile__heat-value">{heat.percent}%</span>
        </span>
      ) : null}

      {ripple ? <span className="tile__ripple" aria-hidden="true" /> : null}
    </button>
  );
}
