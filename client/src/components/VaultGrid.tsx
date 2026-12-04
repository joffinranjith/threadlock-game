import type { HeatmapStats, RecordedProbe, SessionView, VaultSession } from '@shared/types';
import type { PublicVault } from '@shared/types';
import { Tile } from './Tile';

export interface VaultGridProps {
  readonly vault: PublicVault;
  readonly session: SessionView | VaultSession;
  readonly heatmap: HeatmapStats;
  readonly showHeat: boolean;
  readonly busy: boolean;
  readonly focusIndex: number;
  readonly lastProbe: RecordedProbe | null;
  readonly probeTick: number;
  readonly demoOrder: Record<string, number>;
  readonly onProbe: (index: number) => void;
  readonly onFocusTile: (index: number) => void;
}

export function VaultGrid({
  vault,
  session,
  heatmap,
  showHeat,
  busy,
  focusIndex,
  lastProbe,
  probeTick,
  demoOrder,
  onProbe,
  onFocusTile,
}: VaultGridProps) {
  const probes = new Map(session.probes.map((probe) => [probe.tileIndex, probe]));
  const heats = new Map(heatmap.tiles.map((tile) => [tile.index, tile]));
  const maxHeat = heatmap.tiles.reduce((max, tile) => Math.max(max, tile.percent), 0);
  const active = session.status === 'ACTIVE';
  const tiles = [...vault.tiles].sort((a, b) => a.index - b.index);

  return (
    <div className="tl-grid" role="grid" aria-label="Tactical vault grid" data-testid="vault-grid">
      {tiles.map((tile) => {
        const probe = probes.get(tile.index) ?? null;
        const heat = heats.get(tile.index) ?? null;
        const demoStep = demoOrder[String(tile.index)];
        return (
          <Tile
            key={`${vault.vaultKey}-${tile.index}`}
            tile={tile}
            probe={probe}
            heat={heat}
            maxHeat={maxHeat}
            showHeat={showHeat}
            disabled={!active || busy || probe !== null}
            focused={focusIndex === tile.index}
            ripple={lastProbe?.tileIndex === tile.index && probeTick > 0}
            animationDelayMs={demoStep !== undefined ? demoStep * 260 : undefined}
            onProbe={onProbe}
            onFocusTile={onFocusTile}
          />
        );
      })}
    </div>
  );
}
