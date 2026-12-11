import { daysBetween, jpDate } from '../domain/dates';
import type { WeightPoint } from '../domain/tdee';
import { emaTrend } from '../domain/tdee';

const W = 326;

function scaleX(dates: string[], w: number, pad = 6) {
  const first = dates[0];
  const span = Math.max(1, daysBetween(first, dates[dates.length - 1]));
  return (d: string) => pad + (daysBetween(first, d) / span) * (w - pad * 2);
}

/** Tiny weight sparkline: faint daily dots + accent trend line. */
export function Sparkline({ points }: { points: WeightPoint[] }) {
  const H = 56;
  const kgs = points.map((p) => p.kg);
  const min = Math.min(...kgs) - 0.2, max = Math.max(...kgs) + 0.2;
  const x = scaleX(points.map((p) => p.date), W);
  const y = (kg: number) => 6 + (1 - (kg - min) / (max - min)) * (H - 14);
  const trend = emaTrend(points, 0.25);
  const d = trend.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.kg).toFixed(1)}`).join(' ');
  const last = trend[trend.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ marginTop: 12, display: 'block' }}>
      <line x1="0" y1={H - 4} x2={W} y2={H - 4} stroke="rgba(255,255,255,.08)" />
      <g fill="var(--t3)" opacity=".55">{points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r="2.5" />)}</g>
      <path d={d} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={x(last.date)} cy={y(last.kg)} r="4.5" fill="var(--accent)" />
    </svg>
  );
}

/** Weight chart: daily dots, 7-day EMA line, goal dashed line, forecast band to the goal. */
export function WeightChart({ points, goal, forecast }: { points: WeightPoint[]; goal: number; forecast?: { date: string; kg: number; spread: number } }) {
  const H = 180;
  const trend = emaTrend(points, 0.25);
  const allDates = [...points.map((p) => p.date), ...(forecast ? [forecast.date] : [])];
  const kgs = [...points.map((p) => p.kg), goal, ...(forecast ? [forecast.kg - forecast.spread] : [])];
  const min = Math.floor(Math.min(...kgs) - 0.5), max = Math.ceil(Math.max(...kgs) + 0.5);
  const plotW = W - 30;
  const x = scaleX(allDates, plotW);
  const y = (kg: number) => 12 + (1 - (kg - min) / (max - min)) * (H - 30);
  const ticks = [max, (max + min) / 2, min].map((v) => Math.round(v));
  const last = trend[trend.length - 1];
  const line = trend.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.kg).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ marginTop: 10, display: 'block' }}>
      <g stroke="rgba(255,255,255,.08)">{ticks.map((t) => <line key={t} x1="0" x2={plotW} y1={y(t)} y2={y(t)} />)}</g>
      <g fill="var(--t3)" fontSize="11" textAnchor="end">{ticks.map((t) => <text key={t} x={W} y={y(t) + 4}>{t}</text>)}</g>
      <line x1="0" x2={plotW} y1={y(goal)} y2={y(goal)} stroke="var(--t2)" strokeDasharray="5 5" />
      <text x="4" y={y(goal) - 6} fill="var(--t2)" fontSize="11">目標 {goal}kg</text>
      {forecast && last && (
        <>
          <path d={`M${x(last.date)} ${y(last.kg)} L${x(forecast.date)} ${y(forecast.kg + forecast.spread)} L${x(forecast.date)} ${y(forecast.kg - forecast.spread)} Z`} fill="var(--accent-soft)" />
          <path d={`M${x(last.date)} ${y(last.kg)} L${x(forecast.date)} ${y(forecast.kg)}`} stroke="var(--accent)" strokeWidth="2" strokeDasharray="2 5" strokeLinecap="round" />
          <text x={x(forecast.date) - 4} y={y(forecast.kg) - 8} fill="var(--accent)" fontSize="11" fontWeight="700" textAnchor="end">予測 {jpDate(forecast.date, false)}</text>
        </>
      )}
      <g fill="var(--t3)" opacity=".5">{points.map((p) => <circle key={p.date} cx={x(p.date)} cy={y(p.kg)} r="2" />)}</g>
      <path d={line} fill="none" stroke="var(--accent)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      {last && <circle cx={x(last.date)} cy={y(last.kg)} r="4.5" fill="var(--accent)" />}
    </svg>
  );
}

/** Small multiple line for e1RM. */
export function MiniLine({ values, color = 'var(--t1)' }: { values: { date: string; value: number }[]; color?: string }) {
  const w = 200, h = 36;
  if (values.length === 0) return <svg width={w} height={h} />;
  const v = values.map((p) => p.value);
  const min = Math.min(...v) - 1, max = Math.max(...v) + 1;
  const x = values.length === 1 ? () => w - 4 : scaleX(values.map((p) => p.date), w, 4);
  const y = (n: number) => 4 + (1 - (n - min) / (max - min)) * (h - 8);
  const d = values.map((p, i) => `${i ? 'L' : 'M'}${x(p.date).toFixed(1)} ${y(p.value).toFixed(1)}`).join(' ');
  const last = values[values.length - 1];
  return (
    <svg viewBox={`0 0 ${w} ${h}`} width="100%" height={h} preserveAspectRatio="none" style={{ display: 'block' }}>
      <path d={d} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <circle cx={x(last.date)} cy={y(last.value)} r="3.5" fill={color} />
    </svg>
  );
}
