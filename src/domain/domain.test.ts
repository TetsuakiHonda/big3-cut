import { describe, expect, it } from 'vitest';
import { estimate1rm, rpePct } from './e1rm';
import { platesFor } from './plates';
import { warmups } from './warmup';
import {
  applySession, closeBlock, generateSession, initialProgram, nextAccessoryKg, nextRotationDay, offsetDelta, readinessAdvice,
} from './program';
import { macroTargets, normalize, searchFoods, type Food } from './nutrition';
import { emaTrend, estimateTdee, suggestKcal } from './tdee';
import { addDays, logicalDate } from './dates';
import type { LoggedSet } from './types';

describe('RPE chart', () => {
  it('3 reps @8 ≈ 86.3%', () => expect(rpePct(3, 8)).toBeCloseTo(0.863, 3));
  it('interpolates half RPE', () => expect(rpePct(3, 8.5)).toBeCloseTo((0.863 + 0.892) / 2, 3));
  it('e1RM from 120×3@8 ≈ 139', () => expect(estimate1rm(120, 3, 8)).toBeCloseTo(139.05, 1));
});

describe('plates', () => {
  it('112.5 kg with 1.25s → 25+20+1.25', () => {
    expect(platesFor(112.5, { barKg: 20, collarKg: 0, has125: true }).perSide).toEqual([25, 20, 1.25]);
  });
  it('flags unloadable weights', () => {
    expect(platesFor(112.5, { barKg: 20, collarKg: 0, has125: false }).loadable).toBe(false);
  });
});

describe('warm-ups', () => {
  it('are based on working weight and stay below it', () => {
    const w = warmups('squat', 120, 140);
    expect(w.map((s) => s.kg)).toEqual([20, 47.5, 72.5, 90, 105]);
    expect(w.every((s) => s.kg < 120)).toBe(true);
  });
  it('skip the near-max single on light days', () => {
    expect(warmups('squat', 90, 140).map((s) => s.kg)).toEqual([20, 35, 55, 67.5]);
  });
  it('deadlift has no empty-bar set', () => {
    expect(warmups('deadlift', 130, 150)[0].kg).toBe(52.5);
  });
});

describe('program', () => {
  it('W3 Day1 squat: top 120×3@8 then 112.5×3×4', () => {
    const s = { ...initialProgram(), week: 3 };
    const sq = generateSession({ day: 1, state: s, accessoryHistory: {} })[0];
    const main = sq.sets.filter((x) => x.kind !== 'warmup');
    expect(main[0]).toMatchObject({ kind: 'top', kg: 120, reps: 3, rpe: 8 });
    expect(main.slice(1).map((x) => x.kg)).toEqual([112.5, 112.5, 112.5, 112.5]);
  });
  it('low readiness drops the top set, a set, and caps RPE at 7', () => {
    const s = { ...initialProgram(), week: 3 };
    const sq = generateSession({ day: 1, state: s, accessoryHistory: {}, low: true })[0];
    const main = sq.sets.filter((x) => x.kind !== 'warmup');
    expect(main.some((x) => x.kind === 'top')).toBe(false);
    expect(main.length).toBe(3);
    expect(main.every((x) => (x.rpe ?? 0) <= 7)).toBe(true);
  });
  it('deload halves accessory sets', () => {
    const s = { ...initialProgram(), week: 4 };
    const acc = generateSession({ day: 1, state: s, accessoryHistory: {} }).filter((e) => e.role === 'accessory');
    expect(acc.map((e) => e.sets.length)).toEqual([2, 2, 1, 1]);
  });
  it('rotation: next day and week advance after 3 days; extra day does not count', () => {
    let s = initialProgram();
    expect(nextRotationDay(s)).toBe(1);
    s = applySession(s, { day: 4, low: false, exercises: [] }).state;
    expect(s.doneDays).toEqual([]);
    s = applySession(s, { day: 3, low: false, exercises: [] }).state;
    expect(nextRotationDay(s)).toBe(1);
    s = applySession(s, { day: 1, low: false, exercises: [] }).state;
    const r = applySession(s, { day: 2, low: false, exercises: [] });
    expect(r.state.week).toBe(2);
    expect(r.state.doneDays).toEqual([]);
  });
  it('block ends after week 4', () => {
    let s = { ...initialProgram(), week: 4, doneDays: [1, 2] as (1 | 2 | 3)[] };
    const r = applySession(s, { day: 3, low: false, exercises: [] });
    expect(r.blockEnded).toBe(true);
    s = closeBlock(r.state, []);
    expect(s.block).toBe(2);
    expect(s.week).toBe(1);
  });
});

describe('offsets', () => {
  const set = (rpe: number, reps = 5): LoggedSet => ({ exerciseId: 'squat', kind: 'work', kg: 100, reps, rpe, done: true, plannedReps: 5, plannedRpe: 7 });
  it('easy squat (−2.5) → +5', () => expect(offsetDelta('squat', [set(4.5)], 140)).toBe(5));
  it('easy bench (−2) → +2.5', () => expect(offsetDelta('bench', [{ ...set(5), exerciseId: 'bench' }], 105)).toBe(2.5));
  it('hard (+1) → −2.5', () => expect(offsetDelta('squat', [set(8)], 140)).toBe(-2.5));
  it('missed reps → −5%', () => expect(offsetDelta('squat', [set(9, 4)], 140)).toBe(-7.5));
  it('low readiness sessions do not change offsets', () => {
    const s = applySession(initialProgram(), { day: 1, low: true, exercises: [{ exerciseId: 'squat', pattern: 'heavy', sets: [set(4.5)] }] }).state;
    expect(s.offsets.squat).toBe(0);
  });
});

describe('e1RM block update', () => {
  it('caps increases at +5%', () => {
    const s = closeBlock(initialProgram(), [{ lift: 'squat', kg: 140, reps: 3, rpe: 8, low: false }]);
    expect(s.e1rm.squat).toBe(147);
  });
  it('needs two low blocks to decrease, and ignores low-readiness sets', () => {
    const c = [{ lift: 'bench' as const, kg: 85, reps: 3, rpe: 8, low: false }];
    let s = closeBlock(initialProgram(), c);
    expect(s.e1rm.bench).toBe(105);
    expect(s.pendingDown.bench).toBe(true);
    s = closeBlock(s, c);
    expect(s.e1rm.bench).toBe(100); // capped at −5%
    const t = closeBlock(initialProgram(), [{ lift: 'bench', kg: 80, reps: 3, rpe: 8, low: true }]);
    expect(t.pendingDown.bench).toBe(false);
  });
});

describe('readiness', () => {
  it('post-call + short sleep → swap heavy day to Day3', () => {
    const a = readinessAdvice({ sleep: 4, fatigue: 3, shift: 'post' }, 2, initialProgram());
    expect(a).toMatchObject({ low: true, noTop: true, swapTo: 3 });
  });
  it('normal day → no advice', () => {
    expect(readinessAdvice({ sleep: 7, fatigue: 2, shift: 'day' }, 1, initialProgram()).low).toBe(false);
  });
});

describe('accessories', () => {
  it('double progression', () => {
    expect(nextAccessoryKg('military', { kg: 40, reps: [10, 10, 10], rpes: [7, 8, 8] })).toBe(42.5);
    expect(nextAccessoryKg('military', { kg: 40, reps: [10, 9, 8], rpes: [7, 8, 9] })).toBe(40);
    expect(nextAccessoryKg('abwheel', { kg: 0, reps: [15, 15], rpes: [] })).toBe(0);
  });
});

describe('nutrition', () => {
  it('macro targets: P fixed, F ≥55 g', () => {
    expect(macroTargets(2330, 175)).toEqual({ kcal: 2330, p: 175, f: 65, c: 262 });
    expect(macroTargets(2000, 175).f).toBe(56);
  });
  it('kana-insensitive search', () => {
    const foods: Food[] = [{ id: '1', name: 'とりむね 皮なし', per100: { kcal: 105, p: 23, f: 2, c: 0 } }];
    expect(normalize('トリムネ')).toBe('とりむね');
    expect(searchFoods(foods, 'トリ').length).toBe(1);
  });
});

describe('TDEE', () => {
  const today = '2026-12-31';
  const weights = Array.from({ length: 21 }, (_, i) => ({ date: addDays(today, -20 + i), kg: 81 - i * 0.06 }));
  const intake = weights.map((w) => ({ date: w.date, kcal: 2300, complete: true }));
  it('back-calculates TDEE from intake and trend', () => {
    const e = estimateTdee(weights, intake, today)!;
    expect(e.tdee).toBeGreaterThan(2600);
    expect(e.tdee).toBeLessThan(2800);
  });
  it('needs enough data', () => {
    expect(estimateTdee(weights.slice(-5), intake, today)).toBeNull();
  });
  it('caps suggestion at ±150 and floor 2000', () => {
    const e = { tdee: 2100, avgIntake: 2300, slopeKgPerWeek: 0.2, days: 21, completeDays: 21 };
    const s = suggestKcal(2100, e, 80, 3);
    expect(s.kcal).toBe(2000);
  });
  it('ema trend is smooth', () => {
    expect(emaTrend([{ date: '2026-01-01', kg: 80 }, { date: '2026-01-02', kg: 82 }])[1].kg).toBeCloseTo(80.2);
  });
});

describe('dates', () => {
  it('before 4:00 counts as previous day', () => {
    expect(logicalDate(new Date(2026, 11, 11, 3, 30))).toBe('2026-12-10');
    expect(logicalDate(new Date(2026, 11, 11, 4, 30))).toBe('2026-12-11');
  });
});
