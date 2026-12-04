import { buildSignalCard, formatDuration } from '@shared/scorecard';
import { TARGET_COUNT, TIER_META } from '@shared/types';
import type {
  FlairTier,
  InitResponse,
  ShareCommentResponse,
  SolutionReveal,
} from '@shared/types';

export interface EndGameDrawerProps {
  readonly open: boolean;
  readonly data: InitResponse;
  readonly solution: SolutionReveal | null;
  readonly flairUpgraded: FlairTier | null;
  readonly share: ShareCommentResponse | null;
  readonly busy: boolean;
  readonly onClose: () => void;
  readonly onShare: () => void;
  readonly onReset: () => void;
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border border-white/10 bg-obsidian/55 px-2 py-1.5">
      <div className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-faint">{label}</div>
      <div className="mt-0.5 font-mono text-[13px] font-semibold text-ink">{value}</div>
      {note ? <div className="text-[8.5px] text-ink-faint">{note}</div> : null}
    </div>
  );
}

export function EndGameDrawer({
  open,
  data,
  solution,
  flairUpgraded,
  share,
  busy,
  onClose,
  onShare,
  onReset,
}: EndGameDrawerProps) {
  if (!open) return null;

  const { session, profile, vault } = data;
  const won = session.status === 'WON';
  const used = session.probes.length;
  const locks = session.lockedTiers.length;
  const seconds = session.solvedInSeconds ?? 0;
  const preview = buildSignalCard({
    vaultId: vault.vaultId,
    status: won ? 'WON' : 'LOST',
    probesUsed: used,
    maxProbes: vault.maxProbes,
    locks,
    targetCount: TARGET_COUNT,
    solveSeconds: seconds,
    streak: profile.currentStreak,
    percentile: data.percentile,
    subreddit: profile.subreddit,
  });

  const flairLine = won
    ? flairUpgraded
      ? `${flairUpgraded.emoji} ${flairUpgraded.label} equipped as your r/${profile.subreddit} flair.`
      : profile.flair.key === 'INITIATE'
        ? `Streak saved at ${profile.currentStreak}. Flair unlocks at a 3-day streak.`
        : `No tier change this run — you are flying ${profile.flair.emoji} ${profile.flair.label}.`
    : 'Streak reset — but the archive stays open for practice runs.';

  const targets = solution?.targets ?? [];

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center">
      <button
        type="button"
        aria-label="Close telemetry"
        className="absolute inset-0 bg-black/70 backdrop-blur-[2px] sheet-enter"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Vault telemetry"
        className="drawer-panel relative z-10 max-h-[88dvh] w-full max-w-[620px] overflow-y-auto scroll-thin rounded-t-2xl border-t border-white/15 bg-elevated px-3 pb-4 pt-2.5 shadow-[0_-20px_60px_-20px_rgba(0,0,0,0.9)]"
        data-testid="endgame-drawer"
      >
        <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />

        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="font-mono text-[8.5px] uppercase tracking-[0.2em] text-ember">
              Vault telemetry
            </div>
            <h2
              className={`text-[17px] font-bold leading-tight ${won ? 'text-lock-soft' : 'text-ember-soft'}`}
              data-testid="endgame-headline"
            >
              {won ? '🔓 VAULT BREACHED' : '🔒 VAULT SEALED'}
            </h2>
            <p className="text-[10px] text-ink-dim">
              {vault.vaultId} · {vault.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="tl-btn px-2 py-1 font-mono text-[10px] text-ink-dim"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          <Stat label="Probes" value={`${used}/${vault.maxProbes}`} note={`${locks}/${TARGET_COUNT} locks`} />
          <Stat label="Solve time" value={formatDuration(seconds)} note={won ? 'clean run' : 'time up'} />
          <Stat label="Beats" value={`${data.percentile}%`} note={`of r/${profile.subreddit}`} />
          <Stat label="Streak" value={`${profile.currentStreak}🔥`} note={`best ${profile.bestStreak}`} />
        </div>

        <div className="mt-2 flex items-start gap-2 rounded-lg border border-white/10 bg-obsidian/50 px-2 py-1.5">
          <span className="text-[13px]" aria-hidden="true">
            {profile.flair.emoji}
          </span>
          <div className="min-w-0">
            <div className="text-[10px] font-semibold text-ink">{profile.flair.label}</div>
            <p className="text-[9.5px] leading-snug text-ink-dim" data-testid="flair-notice">
              {flairLine}
            </p>
            {profile.nextFlair && profile.nextFlairIn !== null ? (
              <p className="mt-0.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-faint">
                Next: {profile.nextFlair.emoji} {profile.nextFlair.label} in {profile.nextFlairIn} day
                {profile.nextFlairIn === 1 ? '' : 's'}
              </p>
            ) : null}
          </div>
        </div>

        {targets.length > 0 ? (
          <div className="mt-2.5">
            <div className="mb-1 font-mono text-[8px] uppercase tracking-[0.16em] text-ink-faint">
              Solution
            </div>
            <ul className="grid grid-cols-2 gap-1">
              {targets.map((target) => (
                <li
                  key={target.index}
                  className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-obsidian/50 px-1.5 py-1"
                >
                  <span
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-[10px]"
                    style={{
                      background: `${TIER_META[target.tier].color}22`,
                      color: TIER_META[target.tier].color,
                    }}
                    aria-hidden="true"
                  >
                    {TIER_META[target.tier].glyph}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-mono text-[8px] uppercase tracking-[0.1em] text-ink-faint">
                      {target.coordinate} · {TIER_META[target.tier].badge}
                    </div>
                    <div className="truncate text-[10px] text-ink">{target.label}</div>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="mt-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-faint">
              Top streak leaderboard
            </span>
            <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-ink-faint">
              r/{profile.subreddit}
            </span>
          </div>
          {data.leaderboard.length > 0 ? (
            <ol className="grid gap-1" data-testid="leaderboard">
              {data.leaderboard.map((entry) => (
                <li
                  key={entry.userId}
                  className="flex items-center gap-2 rounded-lg border border-white/10 bg-obsidian/50 px-2 py-1"
                >
                  <span className="w-4 font-mono text-[9px] text-ink-faint">#{entry.rank}</span>
                  <img
                    src={entry.snoovatarUrl}
                    alt=""
                    width={20}
                    height={20}
                    loading="lazy"
                    className="h-5 w-5 rounded-md border border-white/10 bg-obsidian object-cover"
                  />
                  <span className="min-w-0 flex-1 truncate text-[10px] text-ink">
                    u/{entry.username}
                  </span>
                  <span className="text-[10px]" aria-hidden="true">
                    {entry.flair.emoji}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-signal-soft">
                    {entry.streak}🔥
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="rounded-lg border border-dashed border-white/10 px-2 py-2 text-[9.5px] text-ink-faint">
              No streaks on the board yet. Use “Seed community” to load a live subreddit board.
            </p>
          )}
        </div>

        <div className="mt-2.5">
          <div className="mb-1 flex items-center justify-between">
            <span className="font-mono text-[8px] uppercase tracking-[0.16em] text-ink-faint">
              Signal card preview
            </span>
            <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-lock-soft">
              spoiler-free
            </span>
          </div>
          <pre className="share-card" data-testid="share-preview">
            {share?.text ?? preview}
          </pre>
          <button
            type="button"
            onClick={onShare}
            disabled={busy}
            className="tl-btn tl-btn--primary mt-1.5 flex w-full items-center justify-center gap-2 py-2 text-[11.5px] font-semibold"
            data-testid="post-signal-card"
          >
            <span aria-hidden="true">✦</span>
            {share ? 'Post signal card again' : 'Post Signal Card to Comments'}
          </button>
          {share ? (
            <p className="mt-1 text-[9px] text-ink-dim" data-testid="share-notice">
              {share.notice}
              {share.permalink ? (
                <>
                  {' · '}
                  <a
                    className="text-ember-soft underline"
                    href={share.permalink}
                    target="_blank"
                    rel="noreferrer"
                  >
                    view comment
                  </a>
                </>
              ) : null}
            </p>
          ) : null}
        </div>

        <div className="mt-2.5 flex gap-1.5">
          <button
            type="button"
            onClick={onReset}
            disabled={busy}
            className="tl-btn flex-1 py-2 text-[10.5px] text-ink"
          >
            ↺ Replay this vault
          </button>
          <button
            type="button"
            onClick={onClose}
            className="tl-btn flex-1 py-2 text-[10.5px] text-ink-dim"
          >
            Back to grid
          </button>
        </div>
      </div>
    </div>
  );
}
