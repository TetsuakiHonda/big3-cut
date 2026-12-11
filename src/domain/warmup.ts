import { round } from './e1rm';
import type { Lift, PlannedSet } from './types';

/**
 * Warm-up ladder based on the first working weight (not on 1RM).
 * SQ/BP: bar×10 → 40%×5 → 60%×3 → 75%×2 → 87.5%×1 (last step only when the day is heavy)
 * DL:    40%×5 → 60%×3 → 80%×1
 */
export function warmups(lift: Lift, workKg: number, e1rm: number, barKg = 20, step = 2.5): PlannedSet[] {
  const heavy = workKg >= e1rm * 0.75;
  const ladder: [number, number][] = lift === 'deadlift'
    ? [[0.4, 5], [0.6, 3], [0.8, 1]]
    : [[0.4, 5], [0.6, 3], [0.75, 2], ...(heavy ? [[0.875, 1] as [number, number]] : [])];

  const out: PlannedSet[] = [];
  if (lift !== 'deadlift') out.push({ kind: 'warmup', kg: barKg, reps: 10 });
  let last = lift === 'deadlift' ? 0 : barKg;
  for (const [pct, reps] of ladder) {
    const kg = round(workKg * pct, step);
    if (kg <= last || kg >= workKg) continue;
    out.push({ kind: 'warmup', kg, reps });
    last = kg;
  }
  return out;
}
