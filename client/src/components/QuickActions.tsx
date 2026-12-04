export interface QuickAction {
  readonly id: string;
  readonly label: string;
  readonly glyph: string;
  readonly run: () => void;
  readonly disabled?: boolean;
  readonly active?: boolean;
}

export interface QuickActionsProps {
  readonly actions: readonly QuickAction[];
  readonly busy: boolean;
}

export function QuickActions({ actions, busy }: QuickActionsProps) {
  return (
    <section className="tl-panel px-2 py-2" aria-label="Quick actions">
      <div className="mb-1 flex items-center justify-between px-1">
        <span className="font-mono text-[8px] uppercase tracking-[0.18em] text-ink-faint">
          Quick actions
        </span>
        <span className="font-mono text-[8px] uppercase tracking-[0.14em] text-ink-faint">
          keys 1–6
        </span>
      </div>
      <div className="grid grid-cols-3 gap-1" data-testid="quick-actions">
        {actions.map((action, index) => (
          <button
            key={action.id}
            type="button"
            onClick={action.run}
            disabled={busy || action.disabled}
            aria-pressed={action.active}
            className={[
              'tl-btn flex items-center gap-1.5 px-1.5 py-1.5 text-left text-[9.5px] leading-tight',
              action.active ? 'border-signal/60 bg-signal/10 text-signal-soft' : 'text-ink-dim',
            ].join(' ')}
            title={`${action.label} (key ${index + 1})`}
          >
            <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded border border-white/10 bg-obsidian/70 font-mono text-[8px] text-ink-faint">
              {index + 1}
            </span>
            <span aria-hidden="true" className="text-[10px]">
              {action.glyph}
            </span>
            <span className="min-w-0 truncate">{action.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
