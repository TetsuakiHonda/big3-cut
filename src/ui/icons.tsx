import type { SVGProps } from 'react';

const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
type P = SVGProps<SVGSVGElement> & { size?: number };
const svg = (d: React.ReactNode) => ({ size = 24, ...p }: P) => (
  <svg width={size} height={size} viewBox="0 0 24 24" {...base} {...p}>{d}</svg>
);

export const IHome = svg(<path d="M4 10.5 12 4l8 6.5V20h-5v-6H9v6H4z" />);
export const ITraining = svg(<path d="M2 12h20M5 8v8M8 6v12M16 6v12M19 8v8" />);
export const IMeal = svg(<path d="M7 3v8a2 2 0 0 0 4 0V3M9 11v10M17 3c-2 0-3 2.5-3 6s1 4 3 4v8" />);
export const IChart = svg(<path d="M4 19l5-6 4 3 7-9" />);
export const IChevronR = svg(<path d="M9 6l6 6-6 6" />);
export const IChevronL = svg(<path d="M15 6l-6 6 6 6" />);
export const IPlus = svg(<path d="M12 5v14M5 12h14" />);
export const ISearch = svg(<><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></>);
export const ICamera = svg(<><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>);
export const ISwap = svg(<path d="M7 4v16M7 20l-3-3M7 20l3-3M17 20V4M17 4l-3 3M17 4l3 3" />);
export const ITrash = svg(<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />);
export const IClose = svg(<path d="M6 6l12 12M18 6L6 18" />);
export const IGear = svg(<><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></>);

export function Check({ size = 16, animate = true }: { size?: number; animate?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3.5} strokeLinecap="round">
      <path className={animate ? 'check-path' : undefined} d="M5 12l5 5 9-10" />
    </svg>
  );
}
