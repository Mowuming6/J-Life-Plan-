import type { CSSProperties } from 'react';

// Shared floating tooltip box style.
// Used by the planner week-view day cells, the completion heatmap, and the
// navigation cards so they all look identical. `dark` switches between the
// dark-theme (dark box) and light-theme (light box) color schemes.
export const tooltipBoxStyle = (dark: boolean): CSSProperties => ({
  position: 'fixed',
  background: dark ? '#1e293b' : '#ffffff',
  color: dark ? '#ffffff' : '#1f2937',
  padding: '6px 10px',
  borderRadius: 6,
  fontSize: 12,
  lineHeight: 1.5,
  pointerEvents: 'none',
  zIndex: 99999,
  whiteSpace: 'pre-line',
  boxShadow: dark ? '0 4px 12px rgba(0,0,0,0.5)' : '0 4px 12px rgba(0,0,0,0.15)',
  border: `1px solid ${dark ? '#334155' : '#e2e8f0'}`,
});
