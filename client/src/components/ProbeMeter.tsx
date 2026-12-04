import { MAX_PROBES, TARGET_COUNT, TIER_META, type LockTier, type SessionView } from '@shared/types';

export interface ProbeMeterProps {
  readonly session: SessionView;
}

const TIER_ORDER: readonly LockTier[] = ['CORE', 'BRIDGE', 'ECHO', 'KEYSTONE'];

/** One-row 32px energy meter: probes left, pips, tier progress, lock count. */
export function ProbeMeter({ session }: ProbeMeterProps) {
  const used = session.probes.length;
  const remaining = session.remainingProbes;
  const locks = session.lockedTiers;

  return (
    <section
      className="tl-panel flex h-8 items-center gap-1.5 px-2"
      aria-label="Probe energy meter"
    >
      <span className="shrink-0 font-mono text-[7.5px] uppercase tracking-[0.14em] text-ink-faint">
        Probes
      </span>
      <span
        className="shrink-0 font-mono text-[10px] font-semibold leading-none text-ink"
        data-testid="probe-count"
      >
        {remaining}/{MAX_PROBES}
      </span>
      <span className="shrink-0 font-mono text-[8px] leading-none text-ink-faint" data-testid="probe-used">
        {used} used
      </span>

      <div className="flex min-w-0 flex-1 items-center gap-[3px]" aria-hidden="true">
        {Array.from({ length: MAX_PROBES }, (_, index) => (
          <span
            key={index}
            className={`meter-pip${index < used ? ' meter-pip--filled' : ''}`}
            style={{ height: 6 }}
          />
        ))}
      </div>

      <div className="flex shrink-0 items-center gap-[3px]">
        {TIER_ORDER.map((tier) => {
          const on = locks.includes(tier);
          return (
            <span
              key={tier}
              className={`lock-dot${on ? ' lock-dot--on' : ''}`}
              title={`${TIER_META[tier].badge} — ${on ? 'locked' : 'live'}`}
            >
              <span aria-hidden="true">{TIER_META[tier].glyph}</span>
            </span>
          );
        })}
      </div>

      <span
        className={`shrink-0 font-mono text-[9px] font-semibold leading-none ${
          locks.length >= TARGET_COUNT ? 'text-lock-soft' : 'text-ink-dim'
        }`}
        data-testid="lock-count"
      >
        {locks.length}/{TARGET_COUNT}
      </span>
    </section>
  );
}
