import { db, getProgram, getSettings, saveProgram, type Session, type SetRow } from './schema';
import {
  applySession, closeBlock, generateSession, type AccessoryHistory, type E1rmCandidate,
} from '../domain/program';
import { daysBetween, logicalDate } from '../domain/dates';
import { estimate1rm } from '../domain/e1rm';
import { stepFor } from '../domain/plates';
import type { DayId, ExerciseId, Lift, LoggedSet, PlannedExercise, Readiness } from '../domain/types';
import { LIFTS } from '../domain/types';

export async function today(): Promise<string> {
  const s = await getSettings();
  return logicalDate(new Date(), s.dayCutoffHour);
}

/** Most recent completed performance of each accessory (for double progression). */
export async function accessoryHistory(): Promise<Partial<Record<ExerciseId, AccessoryHistory>>> {
  const done = await db.sessions.where('status').equals('done').reverse().sortBy('startedAt');
  const out: Partial<Record<ExerciseId, AccessoryHistory>> = {};
  for (const s of done.slice(0, 30)) {
    const rows = (await db.sets.where('sessionId').equals(s.id!).toArray()).filter((r) => r.done && r.kind === 'work');
    const byEx = new Map<ExerciseId, SetRow[]>();
    rows.forEach((r) => byEx.set(r.exerciseId, [...(byEx.get(r.exerciseId) ?? []), r]));
    for (const [ex, list] of byEx) {
      if (out[ex] || (LIFTS as string[]).includes(ex)) continue;
      out[ex] = { kg: Math.max(...list.map((r) => r.kg)), reps: list.map((r) => r.reps), rpes: list.map((r) => r.rpe) };
    }
  }
  return out;
}

export async function rotationSessionsLast7Days(date: string): Promise<number> {
  const done = await db.sessions.where('status').equals('done').toArray();
  return done.filter((s) => s.day >= 1 && s.day <= 3 && daysBetween(s.date, date) < 7 && daysBetween(s.date, date) >= 0).length;
}

export async function planFor(day: DayId, opts: { low: boolean; noTop: boolean }): Promise<PlannedExercise[]> {
  const [state, settings, hist, date] = await Promise.all([getProgram(), getSettings(), accessoryHistory(), today()]);
  const daysToMeet = settings.competitionDate ? daysBetween(date, settings.competitionDate) : undefined;
  return generateSession({
    day, state, accessoryHistory: hist, low: opts.low, noTop: opts.noTop,
    step: stepFor(settings), barKg: settings.barKg, daysToMeet,
  });
}

export async function startSession(day: DayId | 0, plan: PlannedExercise[], low: boolean, noTop: boolean, readiness?: Readiness): Promise<number> {
  const [state, date] = await Promise.all([getProgram(), today()]);
  return db.transaction('rw', db.sessions, db.sets, async () => {
    const id = (await db.sessions.add({
      date, day, block: state.block, week: state.week, low, noTop, readiness, plan, status: 'active', startedAt: Date.now(),
    })) as number;
    let order = 0;
    const rows: SetRow[] = [];
    for (const ex of plan) {
      for (const s of ex.sets) {
        rows.push({
          sessionId: id, date, exerciseId: ex.exerciseId, order: order++, kind: s.kind,
          kg: s.kg, reps: s.reps, done: false,
          plannedKg: s.kg, plannedReps: s.reps, plannedRepsMin: s.repsMin, plannedRpe: s.rpe,
        });
      }
    }
    await db.sets.bulkAdd(rows);
    return id as number;
  });
}

export async function activeSession(): Promise<Session | undefined> {
  return db.sessions.where('status').equals('active').first();
}

/** PR label for a completed set (rep PR by weight at ≥ reps, or estimated 1RM PR for main lifts). */
export async function detectPr(row: SetRow): Promise<string | undefined> {
  if (row.kind === 'warmup' || row.kg <= 0) return undefined;
  const prev = (await db.sets.where('exerciseId').equals(row.exerciseId).toArray())
    .filter((r) => r.done && r.kind !== 'warmup' && r.sessionId !== row.sessionId);
  if (prev.length === 0) return undefined;
  const isLift = (LIFTS as string[]).includes(row.exerciseId);
  if (isLift) {
    const e = estimate1rm(row.kg, row.reps, row.rpe);
    const bestE = Math.max(...prev.map((r) => estimate1rm(r.kg, r.reps, r.rpe)));
    if (e > bestE + 0.01 && row.reps <= 5) return 'e1RM PR';
  }
  const bestAtReps = Math.max(0, ...prev.filter((r) => r.reps >= row.reps).map((r) => r.kg));
  if (row.kg > bestAtReps) return `${row.reps}RM PR`;
  return undefined;
}

export async function finishSession(sessionId: number): Promise<{ blockEnded: boolean; newE1rm?: Record<Lift, number> }> {
  const session = await db.sessions.get(sessionId);
  if (!session) return { blockEnded: false };
  const rows = await db.sets.where('sessionId').equals(sessionId).sortBy('order');
  const state = await getProgram();
  let blockEnded = false;
  let newE1rm: Record<Lift, number> | undefined;
  const anyDone = rows.some((r) => r.done);

  if (session.day !== 0 && anyDone) {
    const exercises = session.plan.map((p) => ({
      exerciseId: p.exerciseId,
      pattern: p.pattern,
      sets: rows.filter((r) => r.exerciseId === p.exerciseId).map<LoggedSet>((r) => ({
        exerciseId: r.exerciseId, kind: r.kind, kg: r.kg, reps: r.reps, rpe: r.rpe, done: r.done,
        plannedReps: r.plannedReps, plannedRpe: r.plannedRpe,
      })),
    }));
    const res = applySession(state, { day: session.day, low: session.low, exercises });
    let next = res.state;
    if (res.blockEnded) {
      blockEnded = true;
      const blockSessions = await db.sessions.where('block').equals(state.block).toArray();
      const lowById = new Map(blockSessions.map((s) => [s.id!, s.low]));
      const ids = new Set(blockSessions.map((s) => s.id!));
      const all = (await db.sets.toArray()).filter((r) => ids.has(r.sessionId) && r.done && r.kind !== 'warmup' && (LIFTS as string[]).includes(r.exerciseId));
      const candidates: E1rmCandidate[] = all.map((r) => ({ lift: r.exerciseId as Lift, kg: r.kg, reps: r.reps, rpe: r.rpe, low: lowById.get(r.sessionId) ?? false }));
      next = closeBlock(next, candidates);
      newE1rm = next.e1rm;
      const date = await today();
      await db.e1rmLog.bulkAdd(LIFTS.map((lift) => ({ date, lift, value: next.e1rm[lift] })));
    }
    await saveProgram(next);
  }
  await db.sessions.update(sessionId, { status: 'done', endedAt: Date.now() });
  if (!anyDone) await discardSession(sessionId);
  return { blockEnded, newE1rm };
}

export async function discardSession(sessionId: number) {
  await db.transaction('rw', db.sessions, db.sets, async () => {
    await db.sets.where('sessionId').equals(sessionId).delete();
    await db.sessions.delete(sessionId);
  });
}

/** Best estimated 1RM per day from logged sets (for charts), main lifts only. */
export async function e1rmFromSets(): Promise<{ date: string; lift: Lift; value: number }[]> {
  const rows = (await db.sets.toArray()).filter((r) => r.done && r.kind !== 'warmup' && r.reps <= 5 && (LIFTS as string[]).includes(r.exerciseId));
  const best = new Map<string, { date: string; lift: Lift; value: number }>();
  for (const r of rows) {
    const v = estimate1rm(r.kg, r.reps, r.rpe);
    const k = r.date + r.exerciseId;
    if (!best.has(k) || best.get(k)!.value < v) best.set(k, { date: r.date, lift: r.exerciseId as Lift, value: v });
  }
  return [...best.values()].sort((a, b) => a.date.localeCompare(b.date));
}
