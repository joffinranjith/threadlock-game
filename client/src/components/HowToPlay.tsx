export interface HowToPlayProps {
  readonly open: boolean;
  readonly onClose: () => void;
}

const RULES = [
  {
    glyph: '◎',
    title: 'Read the vault',
    body: 'A 5×5 grid hides four node types: CORE, BRIDGE, ECHO, KEYSTONE. You have six probes.',
  },
  {
    glyph: '↑',
    title: 'Resonance is a bearing',
    body: 'A probe on a neutral tile reports an arrow and Δ — the exact Manhattan distance to the nearest live node.',
  },
  {
    glyph: '🔒',
    title: 'Locks re-broadcast',
    body: 'Hit a node and it locks, then emits the bearing to the next live node. Chain all four to breach the vault.',
  },
  {
    glyph: '▦',
    title: 'Beat the subreddit',
    body: 'Every probe feeds the community heatmap. Fewer probes means a higher percentile on the daily board.',
  },
];

export function HowToPlay({ open, onClose }: HowToPlayProps) {
  if (!open) return null;
  return (
    <section className="tl-panel sheet-enter px-3 py-2.5" aria-label="How to play" data-testid="rules">
      <div className="flex items-center justify-between">
        <h2 className="font-mono text-[9px] uppercase tracking-[0.2em] text-ink-dim">
          How to play · 15s
        </h2>
        <button
          type="button"
          onClick={onClose}
          className="tl-btn px-2 py-0.5 font-mono text-[9px] text-ink-dim"
        >
          Close
        </button>
      </div>
      <ul className="mt-2 grid gap-1.5">
        {RULES.map((rule) => (
          <li key={rule.title} className="flex gap-2">
            <span className="mt-[1px] flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-white/10 bg-obsidian/70 text-[11px] text-signal-soft">
              {rule.glyph}
            </span>
            <div>
              <div className="text-[11px] font-semibold text-ink">{rule.title}</div>
              <p className="text-[10px] leading-snug text-ink-dim">{rule.body}</p>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-2 flex items-center justify-between rounded-lg border border-white/10 bg-obsidian/50 px-2 py-1.5 font-mono text-[8.5px] uppercase tracking-[0.1em] text-ink-faint">
        <span>Arrow keys move</span>
        <span>Enter probes</span>
        <span>1–6 actions</span>
      </div>
    </section>
  );
}
