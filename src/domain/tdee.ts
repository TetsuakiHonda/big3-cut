import { daysBetween } from './dates';

export interface WeightPoint { date: string; kg: number }
export interface IntakeDay { date: string; kcal: number; complete: boolean }

/** Exponential moving average trend (α≈0.1), one value per logged day, gaps carried forward. */
export function emaTrend(points: WeightPoint[], alpha = 0.1): WeightPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  const out: WeightPoint[] = [];
  let t: number | undefined;
  let prevDate: string | undefined;
  for (const p of sorted) {
    if (t == null) t = p.kg;
    else {
      const gap = Math.max(1, daysBetween(prevDate!, p.date));
      const a = 1 - Math.pow(1 - alpha, gap);
      t = t + a * (p.kg - t);
    }
    out.push({ date: p.date, kg: t });
    prevDate = p.date;
  }
  return out;
}

/** Simple 7-day trailing mean for display. */
export function rollingMean(points: WeightPoint[], days = 7): WeightPoint[] {
  const sorted = [...points].sort((a, b) => a.date.localeCompare(b.date));
  return sorted.map((p) => {
    const win = sorted.filter((q) => { const d = daysBetween(q.date, p.date); return d >= 0 && d < days; });
    return { date: p.date, kg: win.reduce((s, q) => s + q.kg, 0) / win.length };
  });
}

/** Least squares slope in kg/day. */
export function slopePerDay(points: WeightPoint[]): number {
  if (points.length < 2) return 0;
  const base = points[0].date;
  const xs = points.map((p) => daysBetween(base, p.date));
  const ys = points.map((p) => p.kg);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  for (let i = 0; i < xs.length; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den === 0 ? 0 : num / den;
}

export interface TdeeEstimate {
  tdee: number;
  avgIntake: number;
  slopeKgPerWeek: number;
  days: number;
  completeDays: number;
}

/**
 * Adaptive TDEE over the last `windowDays`: average intake on complete days − weight slope × 7700.
 * Needs ≥14 days of span and ≥10 complete logging days.
 */
export function estimateTdee(weights: WeightPoint[], intake: IntakeDay[], today: string, windowDays = 21): TdeeEstimate | null {
  const inWin = (d: string) => { const x = daysBetween(d, today); return x >= 0 && x < windowDays; };
  const w = weights.filter((p) => inWin(p.date)).sort((a, b) => a.date.localeCompare(b.date));
  const days = intake.filter((d) => inWin(d.date) && d.complete && d.kcal > 0);
  if (w.length < 7 || days.length < 10) return null;
  const span = daysBetween(w[0].date, w[w.length - 1].date);
  if (span < 13) return null;
  // linear regression on raw weights: unbiased over the window (an EMA lags and underestimates the slope)
  const slope = slopePerDay(w);
  const avgIntake = days.reduce((s, d) => s + d.kcal, 0) / days.length;
  return { tdee: avgIntake - slope * 7700, avgIntake, slopeKgPerWeek: slope * 7, days: span + 1, completeDays: days.length };
}

/** Target weekly loss rate (fraction of body weight). */
export const targetRate = (weightKg: number) => (weightKg > 76 ? 0.007 : 0.005);

export interface KcalSuggestion { kcal: number; delta: number; reason: string; dietBreak: boolean }

/**
 * Weekly kcal review. Changes only when the actual pace is >0.2%/week off target, capped at ±150 kcal,
 * floor 2000 kcal. Suggests a diet break every 8+ weeks of continuous deficit.
 */
export function suggestKcal(current: number, est: TdeeEstimate, weightKg: number, weeksDieting: number): KcalSuggestion {
  const actualRate = -est.slopeKgPerWeek / weightKg; // positive = losing
  const goal = targetRate(weightKg);
  const dietBreak = weeksDieting >= 8;
  if (dietBreak) {
    return { kcal: Math.round(est.tdee / 10) * 10, delta: Math.round(est.tdee - current), reason: `減量開始から${weeksDieting}週。1〜2週間、維持カロリーでダイエットブレイクを推奨します。`, dietBreak };
  }
  const off = actualRate - goal;
  if (Math.abs(off) <= 0.002) return { kcal: current, delta: 0, reason: '体重はペースどおりです。目標カロリーは据え置きを提案します。', dietBreak };
  const ideal = est.tdee - (goal * weightKg * 7700) / 7;
  let delta = Math.max(-150, Math.min(150, ideal - current));
  delta = Math.round(delta / 10) * 10;
  let kcal = current + delta;
  if (kcal < 2000) { kcal = 2000; delta = 2000 - current; }
  const why = off > 0 ? '減量ペースが速すぎます（筋力低下のリスク）。' : '減量ペースが目標より遅めです。';
  return { kcal, delta, reason: `${why}目標カロリーを ${delta > 0 ? '+' : ''}${delta} kcal 調整する案です。`, dietBreak };
}
