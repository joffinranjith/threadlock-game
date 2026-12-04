import type { PublicVault } from '@shared/types';

export interface VaultHeaderProps {
  readonly vault: PublicVault;
  readonly heatmapVisible: boolean;
  readonly onToggleHeatmap: () => void;
  readonly onToggleRules: () => void;
  readonly lockedCount: number;
  readonly targetCount: number;
}

/** 40px vault header: title block on the left, heatmap/rules icon triggers on the right. */
export function VaultHeader({
  vault,
  heatmapVisible,
  onToggleHeatmap,
  onToggleRules,
  lockedCount,
  targetCount,
}: VaultHeaderProps) {
  return (
    <section className="tl-panel flex h-10 items-center gap-1.5 px-2" aria-label="Vault briefing">
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-1.5">
          <span className="shrink-0 font-mono text-[7.5px] uppercase tracking-[0.16em] text-ember">
            {vault.vaultId}
          </span>
          <h1 className="truncate text-[12px] font-semibold leading-none text-ink">
            {vault.title}
          </h1>
        </div>
        <p className="mt-[2px] truncate text-[8.5px] leading-none text-ink-faint">
          {vault.subtitle}
        </p>
      </div>

      <span
        className="shrink-0 font-mono text-[8px] uppercase tracking-[0.06em] text-ink-faint"
        title={`${lockedCount} of ${targetCount} nodes locked`}
      >
        {lockedCount}/{targetCount}
      </span>

      <button
        type="button"
        onClick={onToggleHeatmap}
        aria-pressed={heatmapVisible}
        aria-label="Community heatmap"
        title={heatmapVisible ? 'Community heatmap on' : 'Show community heatmap'}
        className={`tl-icon${heatmapVisible ? ' tl-icon--on' : ''}`}
        data-testid="heat-toggle"
      >
        <span aria-hidden="true">▦</span>
      </button>

      <button
        type="button"
        onClick={onToggleRules}
        aria-label="How to play"
        title="How to play (15s)"
        className="tl-icon"
        data-testid="rules-toggle"
      >
        <span aria-hidden="true">?</span>
      </button>
    </section>
  );
}
