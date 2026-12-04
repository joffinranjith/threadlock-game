import { useEffect, useMemo } from 'react';
import { createHttpApi, type ThreadlockApi } from './api';
import { DEFAULT_HINT, useGame } from './useGame';
import { EndGameDrawer } from './components/EndGameDrawer';
import { HintStrip } from './components/HintStrip';
import { HowToPlay } from './components/HowToPlay';
import { IdentityBar } from './components/IdentityBar';
import { ProbeMeter } from './components/ProbeMeter';
import { QuickActions, type QuickAction } from './components/QuickActions';
import { Skeleton } from './components/Skeleton';
import { VaultGrid } from './components/VaultGrid';
import { VaultHeader } from './components/VaultHeader';

export interface AppProps {
  readonly api?: ThreadlockApi;
}

function ErrorState({ message, onRetry }: { message: string | null; onRetry: () => void }) {
  return (
    <div className="tl-shell">
      <div
        className="tl-panel border-ember/50 px-3 py-3"
        role="alert"
        data-testid="error-banner"
      >
        <div className="font-mono text-[9px] uppercase tracking-[0.18em] text-ember">
          Relay error
        </div>
        <p className="mt-1 text-[11px] leading-snug text-ink">
          {message ?? 'The vault relay dropped that signal.'}
        </p>
        <button
          type="button"
          onClick={onRetry}
          className="tl-btn tl-btn--primary mt-2 px-3 py-1.5 text-[10.5px] font-semibold"
        >
          Reconnect to the vault
        </button>
      </div>
    </div>
  );
}

function LegendChip({ color, label }: { color: string; label: string }) {
  return (
    <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-[0.1em] text-ink-faint">
      <span className="h-1.5 w-1.5 rounded-full" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}

export default function App({ api: injectedApi }: AppProps = {}) {
  const api = useMemo(() => injectedApi ?? createHttpApi(), [injectedApi]);
  const game = useGame(api);
  const data = game.data;

  const actions = useMemo<QuickAction[]>(() => {
    if (!data) return [];
    return [
      {
        id: 'seed',
        label: 'Seed community',
        glyph: '◍',
        run: () => {
          void game.seedCommunity();
        },
      },
      {
        id: 'heat',
        label: game.heatmapVisible ? 'Hide heatmap' : 'Show heatmap',
        glyph: '▦',
        run: game.toggleHeatmap,
        active: game.heatmapVisible,
      },
      {
        id: 'rules',
        label: 'How to play',
        glyph: '?',
        run: game.toggleRules,
        active: game.rulesOpen,
      },
      {
        id: 'reset',
        label: 'Reset vault',
        glyph: '↺',
        run: () => {
          void game.resetVault();
        },
      },
      {
        id: 'share',
        label: 'Post signal card',
        glyph: '✦',
        run: () => {
          void game.sendSignalCard();
        },
        disabled: !game.finished,
      },
      {
        id: 'vault',
        label: 'Switch archive',
        glyph: '⇄',
        run: () => {
          void game.cycleVault();
        },
        disabled: data.vaults.length < 2,
      },
    ];
  }, [data, game]);

  // Global keyboard layer: arrows move the cursor, Enter probes, 1-6 run actions.
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const onControl = target?.tagName === 'BUTTON' || target?.tagName === 'INPUT';

      if (event.key === 'Escape') {
        if (game.drawerOpen) game.closeDrawer();
        else if (game.rulesOpen) game.toggleRules();
        return;
      }
      if (game.drawerOpen) return;
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'ArrowUp' || event.key === 'ArrowDown') {
        const row = Math.floor(game.focusIndex / 5);
        const column = game.focusIndex % 5;
        const nextRow =
          event.key === 'ArrowUp' ? (row + 4) % 5 : event.key === 'ArrowDown' ? (row + 1) % 5 : row;
        const nextColumn =
          event.key === 'ArrowLeft'
            ? (column + 4) % 5
            : event.key === 'ArrowRight'
              ? (column + 1) % 5
              : column;
        game.setFocusIndex(nextRow * 5 + nextColumn);
        event.preventDefault();
        return;
      }
      if (!onControl && (event.key === 'Enter' || event.key === ' ')) {
        event.preventDefault();
        void game.probeTile(game.focusIndex);
        return;
      }
      if (/^[1-6]$/.test(event.key)) {
        const action = actions[Number(event.key) - 1];
        if (action && !action.disabled) {
          event.preventDefault();
          action.run();
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [actions, game]);

  useEffect(() => {
    if (!game.toast) return;
    const timer = window.setTimeout(() => game.dismissToast(), 4600);
    return () => window.clearTimeout(timer);
  }, [game]);

  if (!data) {
    if (game.phase === 'error') return <ErrorState message={game.error} onRetry={() => void game.retry()} />;
    return <Skeleton />;
  }

  const heatVisible = game.heatmapVisible || game.finished;
  const focusedTile = data.vault.tiles[game.focusIndex] ?? data.vault.tiles[0]!;
  const focusedProbe =
    data.session.probes.find((probe) => probe.tileIndex === game.focusIndex) ?? null;
  const lockedCount = data.session.lockedTiers.length;
  const probeDisabled =
    game.busy || game.finished || focusedProbe !== null;

  return (
    <div className="tl-shell">
      <IdentityBar
        profile={data.profile}
        vaults={data.vaults}
        activeVaultKey={data.vault.vaultKey}
        busy={game.busy}
        onSelectVault={(vaultKey) => {
          void game.selectVault(vaultKey);
        }}
        onLoadDemo={() => {
          void game.loadDemo();
        }}
      />

      {game.error ? (
        <div className="tl-panel border-ember/50 px-3 py-2" role="alert" data-testid="error-banner">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10.5px] text-ink">{game.error}</p>
            <button
              type="button"
              onClick={() => void game.retry()}
              className="tl-btn shrink-0 px-2 py-1 font-mono text-[9px] text-ink-dim"
            >
              Retry
            </button>
          </div>
        </div>
      ) : null}

      <VaultHeader
        vault={data.vault}
        heatmapVisible={heatVisible}
        onToggleHeatmap={game.toggleHeatmap}
        onToggleRules={game.toggleRules}
        lockedCount={lockedCount}
        targetCount={data.vault.targetCount}
      />

      <ProbeMeter session={data.session} />

      <HintStrip
        message={game.feedback || DEFAULT_HINT}
        lastProbe={game.lastProbe}
        tile={focusedTile}
        busy={game.busy}
      />

      <section className="tl-panel p-1" aria-label="Vault">
        <VaultGrid
          vault={data.vault}
          session={data.session}
          heatmap={data.heatmap}
          showHeat={heatVisible}
          busy={game.busy}
          focusIndex={game.focusIndex}
          lastProbe={game.lastProbe}
          probeTick={game.probeTick}
          demoOrder={game.demoOrder}
          onProbe={(index) => {
            void game.probeTile(index);
          }}
          onFocusTile={game.setFocusIndex}
        />
      </section>

      <div className="tl-panel flex h-7 items-center gap-1.5 px-2">
        <span className="shrink-0 font-mono text-[9px] font-semibold text-ember">
          {focusedTile.coordinate}
        </span>
        <span className="min-w-0 flex-1 truncate text-[9px] leading-none text-ink-dim">
          {focusedTile.label}
          <span className="text-ink-faint"> · {focusedTile.cluster}</span>
        </span>
        <span className="shrink-0 font-mono text-[7.5px] uppercase tracking-[0.1em] text-ink-faint">
          {focusedProbe ? focusedProbe.outcome.toLowerCase() : 'unprobed'}
        </span>
        <button
          type="button"
          onClick={() => {
            void game.probeTile(game.focusIndex);
          }}
          disabled={probeDisabled}
          className="tl-btn shrink-0 px-1.5 py-[2px] text-[8.5px] leading-none text-ink"
        >
          Probe
        </button>
      </div>

      <QuickActions actions={actions} busy={game.busy} />

      <HowToPlay open={game.rulesOpen} onClose={game.toggleRules} />

      <footer className="flex flex-wrap items-center justify-between gap-1.5 px-1">
        <div className="flex flex-wrap items-center gap-2">
          <LegendChip color="#10B981" label="locked" />
          <LegendChip color="#F59E0B" label="resonance" />
          <LegendChip color="#64748B" label="static" />
          <LegendChip color="#FF4500" label="heat" />
        </div>
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-faint">
          {data.mode === 'local' ? 'local preview' : 'live reddit'} ·{' '}
          {data.session.status === 'ACTIVE'
            ? `${data.session.remainingProbes}/${data.vault.maxProbes} probes left`
            : data.session.status.toLowerCase()}
        </span>
      </footer>

      {game.toast ? (
        <div className="pointer-events-none fixed inset-x-0 bottom-3 z-50 flex justify-center px-3">
          <div
            className="tl-panel pointer-events-auto flex max-w-[560px] items-start gap-2 px-3 py-2 text-[10.5px] leading-snug text-ink shadow-xl"
            role="status"
          >
            <span className="min-w-0 flex-1">{game.toast}</span>
            <button
              type="button"
              onClick={game.dismissToast}
              aria-label="Dismiss message"
              className="shrink-0 font-mono text-[11px] text-ink-faint hover:text-ink"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      <EndGameDrawer
        open={game.drawerOpen}
        data={data}
        solution={game.solution}
        flairUpgraded={game.flairUpgraded}
        share={game.share}
        busy={game.busy}
        onClose={game.closeDrawer}
        onShare={() => {
          void game.sendSignalCard();
        }}
        onReset={() => {
          void game.resetVault();
        }}
      />
    </div>
  );
}
