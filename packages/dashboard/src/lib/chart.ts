import { useEffect, useState } from 'react';

// Shared Recharts presentation so every chart reads the same in both themes.

export const chartAxisTick = { fill: 'var(--fg-muted)', fontSize: 12 } as const;

export const chartTooltipProps = {
  cursor: { stroke: 'var(--border-strong)', strokeWidth: 1, fill: 'var(--bg-subtle)', fillOpacity: 0.6 },
  contentStyle: {
    backgroundColor: 'var(--bg-elevated)',
    border: '1px solid var(--border-default)',
    borderRadius: 'var(--radius-md)',
    boxShadow: 'var(--shadow-md)',
    fontSize: 12,
    padding: '8px 10px',
  },
  labelStyle: { color: 'var(--fg-default)', fontWeight: 500, marginBottom: 4 },
  itemStyle: { color: 'var(--fg-muted)', padding: 0 },
} as const;

export const CHART_SERIES = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
] as const;

/** Recharts animates in JavaScript, so the CSS reduced-motion rule cannot reach it. */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handle = () => setReduced(mq.matches);
    mq.addEventListener('change', handle);
    return () => mq.removeEventListener('change', handle);
  }, []);

  return reduced;
}
