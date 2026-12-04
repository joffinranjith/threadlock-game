import type { UserProfileView, VaultOption } from '@shared/types';
import { FlairBadge } from './FlairBadge';

export interface IdentityBarProps {
  readonly profile: UserProfileView;
  readonly vaults: readonly VaultOption[];
  readonly activeVaultKey: string;
  readonly busy: boolean;
  readonly onSelectVault: (vaultKey: string) => void;
  readonly onLoadDemo: () => void;
}

function shortLabel(option: VaultOption): string {
  return option.isToday ? 'Today' : option.label.replace('Archive #', '#');
}

/**
 * Single 44px identity bar: viewer + flair + streak on the left, vault pills and
 * the demo trigger on the right. One row keeps the grid above the fold on a
 * 360x560 Devvit web view.
 */
export function IdentityBar({
  profile,
  vaults,
  activeVaultKey,
  busy,
  onSelectVault,
  onLoadDemo,
}: IdentityBarProps) {
  return (
    <header className="tl-panel flex h-11 items-center gap-1.5 px-2">
      <img
        src={profile.snoovatarUrl}
        alt={`u/${profile.username} Snoovatar`}
        width={28}
        height={28}
        loading="lazy"
        className="h-7 w-7 shrink-0 rounded-lg border border-white/10 bg-obsidian object-cover"
      />

      <div className="flex min-w-0 items-center gap-1">
        <span
          className="truncate text-[11px] font-semibold leading-none text-ink"
          data-testid="username"
        >
          u/{profile.username}
        </span>
        <FlairBadge flair={profile.flair} compact />
        <span
          className="flex shrink-0 items-center gap-0.5 font-mono text-[10px] font-semibold leading-none text-signal-soft"
          title={`${profile.currentStreak}-day streak · best ${profile.bestStreak}`}
        >
          <span aria-hidden="true">🔥</span>
          <span key={profile.currentStreak} className="streak-value" data-testid="streak-value">
            {profile.currentStreak}
          </span>
        </span>
      </div>

      <div className="ml-auto flex shrink-0 items-center gap-1">
        <div
          role="tablist"
          aria-label="Vault switcher"
          className="flex items-center gap-0.5 rounded-full border border-white/10 bg-obsidian/70 p-[2px]"
        >
          {vaults.map((option) => {
            const active = option.vaultKey === activeVaultKey;
            return (
              <button
                key={option.vaultKey}
                type="button"
                role="tab"
                aria-selected={active}
                disabled={busy}
                onClick={() => onSelectVault(option.vaultKey)}
                title={`${option.label} · ${option.dayLabel} · ${option.status}`}
                className={[
                  'rounded-full px-1.5 py-[2px] font-mono text-[8.5px] uppercase tracking-[0.04em] transition',
                  active
                    ? 'bg-ember/20 text-ink shadow-[inset_0_0_0_1px_rgba(255,69,0,0.55)]'
                    : 'text-ink-faint hover:text-ink-dim',
                ].join(' ')}
              >
                {shortLabel(option)}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className="flex items-center gap-1 rounded-lg border border-ember/60 bg-ember/15 px-1.5 py-[4px] font-mono text-[8.5px] font-semibold uppercase tracking-[0.06em] text-ink transition hover:bg-ember/25 active:translate-y-[1px] disabled:opacity-50"
          onClick={onLoadDemo}
          disabled={busy}
          data-testid="load-demo"
          title="Load winning demo scenario (4/6 probes)"
        >
          <span aria-hidden="true">▶</span>
          <span>{busy ? '…' : 'Demo'}</span>
        </button>
      </div>
    </header>
  );
}
