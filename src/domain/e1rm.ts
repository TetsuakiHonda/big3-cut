// RTS-style RPE chart: % of 1RM by "effective reps" (reps + reps in reserve).
const PCT_BY_EFFECTIVE_REPS = [1.0, 0.955, 0.922, 0.892, 0.863, 0.837, 0.811, 0.786, 0.762, 0.739, 0.707, 0.68, 0.653, 0.626];

/** Fraction of 1RM that `reps` at `rpe` corresponds to. Supports half RPE steps. */
export function rpePct(reps: number, rpe = 10): number {
  const eff = reps + (10 - rpe); // e.g. 3 @8 -> 5
  const i = eff - 1;
  if (i <= 0) return PCT_BY_EFFECTIVE_REPS[0];
  const last = PCT_BY_EFFECTIVE_REPS.length - 1;
  if (i >= last) return PCT_BY_EFFECTIVE_REPS[last] - (i - last) * 0.027;
  const lo = Math.floor(i), hi = Math.ceil(i);
  return PCT_BY_EFFECTIVE_REPS[lo] + (PCT_BY_EFFECTIVE_REPS[hi] - PCT_BY_EFFECTIVE_REPS[lo]) * (i - lo);
}

/** Estimated 1RM from a set. Uses RPE chart when RPE is known, otherwise assumes RPE 10 (all-out). */
export function estimate1rm(kg: number, reps: number, rpe?: number): number {
  if (kg <= 0 || reps <= 0) return 0;
  return kg / rpePct(reps, rpe ?? 10);
}

export const round = (kg: number, step = 2.5) => Math.round(kg / step) * step;
export const floorTo = (kg: number, step = 2.5) => Math.floor(kg / step + 1e-9) * step;
