import type { FlairTier } from '@shared/types';

export interface FlairBadgeProps {
  readonly flair: FlairTier;
  /** Emoji-only variant for the 44px identity bar; the label stays screen-reader only. */
  readonly compact?: boolean;
}

export function FlairBadge({ flair, compact = false }: FlairBadgeProps) {
  return (
    <span
      className={[
        'inline-flex shrink-0 items-center gap-1 rounded-full border font-semibold tracking-wide',
        compact ? 'px-1.5 py-[1px] text-[9px]' : 'px-2 py-[2px] text-[10px]',
      ].join(' ')}
      style={{
        borderColor: `${flair.backgroundColor}88`,
        background: `${flair.backgroundColor}22`,
        color: flair.backgroundColor === '#1F2937' ? '#cbd5f5' : '#fff',
      }}
      title={`${flair.label} — ${flair.blurb}`}
      data-testid="flair-badge"
    >
      <span aria-hidden="true">{flair.emoji}</span>
      {compact ? (
        <span className="sr-only">{flair.label}</span>
      ) : (
        <span className="truncate">{flair.label}</span>
      )}
    </span>
  );
}
