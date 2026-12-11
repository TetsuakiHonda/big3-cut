import { EXERCISES } from './exercises';
import { estimate1rm, round, rpePct } from './e1rm';
import { warmups } from './warmup';
import type {
  DayId, ExerciseId, Lift, LoggedSet, PlannedExercise, PlannedSet, ProgramState, Readiness,
} from './types';
import { LIFTS } from './types';

export const START_E1RM: Record<Lift, number> = { squat: 140, bench: 105, deadlift: 150 };

export function initialProgram(e1rm: Record<Lift, number> = START_E1RM): ProgramState {
  return {
    e1rm: { ...e1rm },
    block: 1,
    week: 1,
    doneDays: [],
    offsets: { squat: 0, bench: 0, deadlift: 0 },
    pendingDown: { squat: false, bench: false, deadlift: false },
    blockStartE1rm: { ...e1rm },
  };
}

export const DAY_LABEL: Record<DayId, string> = { 1: 'Day1', 2: 'Day2', 3: 'Day3', 4: '追加日' };
export const DAY_SUMMARY: Record<DayId, string> = {
  1: 'S重 · B重', 2: 'D重 · B軽', 3: 'S軽 · Bボリューム', 4: 'Bポーズ · 補助',
};

/** Next rotation day (smallest not yet done this week). */
export function nextRotationDay(state: ProgramState): 1 | 2 | 3 {
  return ([1, 2, 3] as const).find((d) => !state.doneDays.includes(d)) ?? 1;
}

/** Suggest the extra day when the 3 rotation days were already trained within the last 7 days. */
export function suggestExtraDay(rotationSessionsLast7Days: number): boolean {
  return rotationSessionsLast7Days >= 3;
}

// ---------- readiness ----------

export interface ReadinessAdvice {
  low: boolean;
  noTop: boolean;
  reasons: string[];
  swapTo?: DayId;
}

export function readinessAdvice(r: Readiness, planned: DayId, state: ProgramState): ReadinessAdvice {
  const reasons: string[] = [];
  if (r.shift === 'post') reasons.push('当直明け');
  if (r.sleep <= 4) reasons.push('睡眠5時間未満');
  if (r.fatigue >= 4) reasons.push('疲労感が強い');
  const low = reasons.length > 0;
  const noTop = r.shift === 'post';
  let swapTo: DayId | undefined;
  // heavy days are 1 (S/B) and 2 (D); Day3 is the light day
  if (low && (planned === 1 || planned === 2) && !state.doneDays.includes(3)) swapTo = 3;
  return { low, noTop, reasons, swapTo };
}

// ---------- prescriptions ----------

interface Rx { pct: number; reps: number; sets: number; rpe: number; top?: { reps: number; rpe: number } }

function heavyRx(week: number): Rx {
  switch (week) {
    case 1: return { pct: 0.70, reps: 5, sets: 5, rpe: 6.5 };
    case 2: return { pct: 0.75, reps: 5, sets: 4, rpe: 7 };
    case 3: return { pct: 0.80, reps: 3, sets: 4, rpe: 7.5, top: { reps: 3, rpe: 8 } };
    default: return { pct: 0.625, reps: 3, sets: 3, rpe: 6 };
  }
}
const squatLightRx = (w: number): Rx => (w === 4 ? { pct: 0.55, reps: 5, sets: 2, rpe: 6 } : { pct: 0.65, reps: 5, sets: 3, rpe: 6 });
const benchLightRx = (w: number): Rx => (w === 4 ? { pct: 0.55, reps: 4, sets: 3, rpe: 6 } : { pct: 0.65, reps: 4, sets: 4, rpe: 6.5 });
function benchVolumeRx(w: number): Rx {
  return [
    { pct: 0.675, reps: 6, sets: 4, rpe: 7 },
    { pct: 0.70, reps: 6, sets: 4, rpe: 7 },
    { pct: 0.725, reps: 5, sets: 4, rpe: 7 },
    { pct: 0.60, reps: 5, sets: 3, rpe: 6 },
  ][Math.min(Math.max(w, 1), 4) - 1];
}
const benchExtraRx: Rx = { pct: 0.65, reps: 5, sets: 4, rpe: 6.5 };

/** Competition peaking (replaces the heavy pattern when the meet is ≤21 days away). */
function peakRx(daysOut: number): Rx {
  if (daysOut > 14) return { pct: 0.85, reps: 2, sets: 3, rpe: 8, top: { reps: 2, rpe: 8.5 } };
  if (daysOut > 7) return { pct: 0.85, reps: 2, sets: 2, rpe: 8, top: { reps: 1, rpe: 8.5 } };
  if (daysOut > 2) return { pct: 0.75, reps: 2, sets: 2, rpe: 6, top: { reps: 1, rpe: 7 } };
  return { pct: 0.6, reps: 2, sets: 2, rpe: 5 };
}

const DAY_PLAN: Record<DayId, { main: [Lift, PlannedExercise['pattern']][]; acc: [ExerciseId, number][] }> = {
  1: { main: [['squat', 'heavy'], ['bench', 'heavy']], acc: [['bulgarian', 3], ['pullup', 3], ['pressdown', 2], ['abwheel', 2]] },
  2: { main: [['deadlift', 'heavy'], ['bench', 'light']], acc: [['military', 3], ['pullup', 3], ['row', 3], ['abwheel', 2]] },
  3: { main: [['squat', 'light'], ['bench', 'volume']], acc: [['rdl', 3], ['military', 3], ['pressdown', 2], ['abwheel', 2]] },
  4: { main: [['bench', 'extra']], acc: [['pullup', 3], ['row', 3], ['pressdown', 2], ['abwheel', 2]] },
};

export interface AccessoryHistory { kg: number; reps: number[]; rpes: (number | undefined)[] }

/** Double progression: all sets at the top of the rep range and max RPE ≤ 8 → add the increment. */
export function nextAccessoryKg(id: ExerciseId, last?: AccessoryHistory): number {
  const def = EXERCISES[id];
  if (def.noLoad || !last) return last?.kg ?? 0;
  const allTop = last.reps.length > 0 && last.reps.every((r) => r >= def.repsMax);
  const rpes = last.rpes.filter((x): x is number => x != null);
  const easyEnough = rpes.length === 0 || Math.max(...rpes) <= 8;
  return allTop && easyEnough ? last.kg + def.increment : last.kg;
}

export interface GenerateOptions {
  day: DayId;
  state: ProgramState;
  accessoryHistory: Partial<Record<ExerciseId, AccessoryHistory>>;
  low?: boolean;          // low readiness: −1 set, RPE cap 7, no top set
  noTop?: boolean;
  step?: number;          // weight rounding step
  barKg?: number;
  daysToMeet?: number;    // peaking when 0..21
}

export function generateSession(o: GenerateOptions): PlannedExercise[] {
  const { day, state } = o;
  const step = o.step ?? 2.5;
  const week = state.week;
  const deload = week === 4;
  const peaking = o.daysToMeet != null && o.daysToMeet >= 0 && o.daysToMeet <= 21 && day !== 4;
  const out: PlannedExercise[] = [];

  for (const [lift, pattern] of DAY_PLAN[day].main) {
    const e1rm = state.e1rm[lift];
    let rx: Rx;
    let pat = pattern;
    if (peaking && pattern === 'heavy') { rx = peakRx(o.daysToMeet!); pat = 'peak'; }
    else if (pattern === 'heavy') { rx = heavyRx(week); if (deload) pat = 'deload'; }
    else if (pattern === 'light') rx = lift === 'squat' ? squatLightRx(week) : benchLightRx(week);
    else if (pattern === 'volume') rx = benchVolumeRx(week);
    else rx = benchExtraRx;
    if (peaking && pattern !== 'heavy') rx = { ...rx, sets: Math.max(2, rx.sets - 1) };

    let sets = rx.sets;
    let rpe = rx.rpe;
    let top = rx.top;
    if (o.low) { sets = Math.max(2, sets - 1); rpe = Math.min(rpe, 7); top = undefined; }
    if (o.noTop) top = undefined;

    const offset = pat === 'peak' ? 0 : state.offsets[lift];
    const workKg = Math.max(o.barKg ?? 20, round(e1rm * rx.pct + offset, step));
    const planned: PlannedSet[] = [];
    if (top) {
      const topKg = round(e1rm * rpePct(top.reps, top.rpe), step);
      planned.push({ kind: 'top', kg: topKg, reps: top.reps, rpe: top.rpe });
    }
    for (let i = 0; i < sets; i++) planned.push({ kind: 'work', kg: workKg, reps: rx.reps, rpe });
    const firstKg = planned[0].kg;
    out.push({
      exerciseId: lift,
      role: 'main',
      pattern: pat,
      pct: top ? rpePct(top.reps, top.rpe) : rx.pct,
      sets: [...warmups(lift, firstKg, e1rm, o.barKg ?? 20, step), ...planned],
      note: lift === 'bench' ? (pattern === 'light' ? 'ポーズ（ナロー可）' : 'ポーズ') : undefined,
    });
  }

  for (const [id, baseSets] of DAY_PLAN[day].acc) {
    const def = EXERCISES[id];
    let n = deload ? Math.ceil(baseSets / 2) : baseSets;
    if (o.low) n = Math.max(1, n - 1);
    const kg = nextAccessoryKg(id, o.accessoryHistory[id]);
    const rpe = id === 'rdl' ? 7 : 8;
    out.push({
      exerciseId: id,
      role: 'accessory',
      sets: Array.from({ length: n }, () => ({ kind: 'work' as const, kg, reps: def.repsMax, repsMin: def.repsMin, rpe: o.low ? 7 : rpe })),
    });
  }
  return out;
}

// ---------- after a session ----------

/** In-block weight adjustment from the last work set's RPE vs. target. */
export function offsetDelta(lift: Lift, workSets: LoggedSet[], e1rm: number): number {
  const done = workSets.filter((s) => s.done);
  if (done.length === 0) return 0;
  if (done.some((s) => s.reps < s.plannedReps || (s.rpe ?? 0) >= 10)) return -round(e1rm * 0.05);
  const last = done[done.length - 1];
  if (last.rpe == null || last.plannedRpe == null) return 0;
  const diff = last.rpe - last.plannedRpe;
  if (lift !== 'bench' && diff <= -2.5) return 5;
  if (diff <= -1.5) return 2.5;
  if (diff >= 1) return -2.5;
  return 0;
}

export interface SessionResult {
  day: DayId;
  low: boolean;
  exercises: { exerciseId: ExerciseId; pattern?: PlannedExercise['pattern']; sets: LoggedSet[] }[];
}

/** Returns the new state after a session and whether the block just ended (caller then runs closeBlock). */
export function applySession(state: ProgramState, r: SessionResult): { state: ProgramState; blockEnded: boolean } {
  const s: ProgramState = structuredClone(state);
  if (!r.low) {
    for (const ex of r.exercises) {
      if (!LIFTS.includes(ex.exerciseId as Lift)) continue;
      if (ex.pattern === 'deload' || ex.pattern === 'extra' || ex.pattern === 'peak') continue;
      const lift = ex.exerciseId as Lift;
      s.offsets[lift] += offsetDelta(lift, ex.sets.filter((x) => x.kind === 'work'), s.e1rm[lift]);
    }
  }
  let blockEnded = false;
  if (r.day !== 4) {
    if (!s.doneDays.includes(r.day)) s.doneDays.push(r.day);
    if (s.doneDays.length >= 3) {
      s.doneDays = [];
      s.week += 1;
      if (s.week > 4) blockEnded = true;
    }
  }
  return { state: s, blockEnded };
}

export interface E1rmCandidate { lift: Lift; kg: number; reps: number; rpe?: number; low: boolean }

/**
 * Block end: update e1RM once from qualifying sets (≤5 reps, RPE 7.5–9.5).
 * Up: max +5%. Down: only if two consecutive blocks came in lower, max −5%. Low-readiness sets never pull it down.
 */
export function closeBlock(state: ProgramState, candidates: E1rmCandidate[]): ProgramState {
  const s: ProgramState = structuredClone(state);
  for (const lift of LIFTS) {
    const cur = s.e1rm[lift];
    const valid = candidates.filter((c) => c.lift === lift && c.reps <= 5 && c.rpe != null && c.rpe >= 7.5 && c.rpe <= 9.5);
    const best = Math.max(0, ...valid.map((c) => estimate1rm(c.kg, c.reps, c.rpe)));
    const bestNormal = Math.max(0, ...valid.filter((c) => !c.low).map((c) => estimate1rm(c.kg, c.reps, c.rpe)));
    if (best >= cur) {
      s.e1rm[lift] = round(Math.min(best, cur * 1.05), 0.5);
      s.pendingDown[lift] = false;
    } else if (bestNormal > 0 && bestNormal < cur * 0.98) {
      if (s.pendingDown[lift]) {
        s.e1rm[lift] = round(Math.max(bestNormal, cur * 0.95), 0.5);
        s.pendingDown[lift] = false;
      } else s.pendingDown[lift] = true;
    } else s.pendingDown[lift] = false;
  }
  s.block += 1;
  s.week = 1;
  s.doneDays = [];
  s.offsets = { squat: 0, bench: 0, deadlift: 0 };
  s.blockStartE1rm = { ...s.e1rm };
  return s;
}

/** Attempt suggestions for meet day. */
export function attempts(e1rm: number, step = 2.5): [number, number, number] {
  return [round(e1rm * 0.91, step), round(e1rm * 0.97, step), round(e1rm * 1.01, step)];
}
