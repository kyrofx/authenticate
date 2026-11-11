// Shared Recharts presentation. Charts are monochrome and do not animate.

export const chartAxisTick = { fill: 'var(--text-subtle)', fontSize: 13, fontFamily: 'var(--font-mono)' } as const;

// A floating layer like any other: bg-raised with a border-strong edge, no elevation.
export const chartTooltipProps = {
  cursor: { stroke: 'var(--border-strong)', strokeWidth: 1 },
  contentStyle: {
    backgroundColor: 'var(--bg-raised)',
    border: '1px solid var(--border-strong)',
    borderRadius: 'var(--radius-md)',
    font: '400 13px/18px var(--font-sans)',
    padding: 'var(--space-2) var(--space-3)',
  },
  labelStyle: { color: 'var(--text)', fontWeight: 500 },
  itemStyle: { color: 'var(--text-muted)', padding: 0 },
  isAnimationActive: false,
} as const;

// Two series: the first text-muted solid, the second danger dashed.
export const seriesFirst = { stroke: 'var(--text-muted)', strokeWidth: 1.5, dot: false, isAnimationActive: false } as const;
export const seriesSecond = {
  stroke: 'var(--danger)',
  strokeWidth: 1.5,
  strokeDasharray: '5 4',
  dot: false,
  isAnimationActive: false,
} as const;
