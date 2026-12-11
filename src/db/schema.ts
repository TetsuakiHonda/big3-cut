import Dexie, { type EntityTable } from 'dexie';
import type {
  DayId, ExerciseId, Lift, Nutrients, PlannedExercise, ProgramState, Readiness, Settings, SetKind,
} from '../domain/types';
import { initialProgram } from '../domain/program';
import { logicalDate } from '../domain/dates';

export const SCHEMA_VERSION = 1;

export interface KV { key: string; value: unknown }

export interface Session {
  id?: number;
  date: string;
  day: DayId | 0;           // 0 = free log
  block: number;
  week: number;
  low: boolean;
  noTop: boolean;
  readiness?: Readiness;
  plan: PlannedExercise[];
  status: 'active' | 'done';
  startedAt: number;
  endedAt?: number;
}

export interface SetRow {
  id?: number;
  sessionId: number;
  date: string;
  exerciseId: ExerciseId;
  order: number;
  kind: SetKind;
  kg: number;
  reps: number;
  rpe?: number;
  done: boolean;
  doneAt?: number;
  plannedKg: number;
  plannedReps: number;
  plannedRepsMin?: number;
  plannedRpe?: number;
  pr?: string;
  note?: string;
}

export interface BodyLog { date: string; weight?: number; bodyFat?: number; waist?: number; steps?: number; afterShift?: boolean }
export interface Pain { id?: number; date: string; part: string; score: number; note?: string }

export type MealSlot = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export const SLOT_LABEL: Record<MealSlot, string> = { breakfast: '朝', lunch: '昼', dinner: '夕', snack: '間食' };

export interface MealItem extends Nutrients {
  name: string;
  foodKey?: string;      // 'm:<id>' (成分表/seed) or 'c:<id>' (custom)
  grams?: number;
  amountLabel?: string;  // e.g. "1皿"
  estimated?: boolean;
}
export interface Meal { id?: number; date: string; slot: MealSlot; items: MealItem[]; photoId?: number; place?: string; createdAt: number }
export interface Photo { id?: number; full: Blob; thumb: Blob; createdAt: number }

export interface CustomFood {
  id?: number;
  name: string;
  kind: 'single' | 'combo';
  per100?: Nutrients;               // single
  unit?: { label: string; grams: number };
  items?: MealItem[];               // combo (snapshot)
  usedAt?: number;
}
export interface Recent { foodKey: string; name: string; usedAt: number; grams?: number; count: number }
export interface DayFlag { date: string; complete: boolean }
export interface E1rmLog { id?: number; date: string; lift: Lift; value: number }

export class Big3DB extends Dexie {
  kv!: EntityTable<KV, 'key'>;
  sessions!: EntityTable<Session, 'id'>;
  sets!: EntityTable<SetRow, 'id'>;
  bodyLogs!: EntityTable<BodyLog, 'date'>;
  pains!: EntityTable<Pain, 'id'>;
  meals!: EntityTable<Meal, 'id'>;
  photos!: EntityTable<Photo, 'id'>;
  customFoods!: EntityTable<CustomFood, 'id'>;
  recents!: EntityTable<Recent, 'foodKey'>;
  days!: EntityTable<DayFlag, 'date'>;
  e1rmLog!: EntityTable<E1rmLog, 'id'>;

  constructor() {
    super('big3cut');
    this.version(SCHEMA_VERSION).stores({
      kv: 'key',
      sessions: '++id, date, status, block',
      sets: '++id, sessionId, exerciseId, date, [exerciseId+date]',
      bodyLogs: 'date',
      pains: '++id, date',
      meals: '++id, date, [date+slot]',
      photos: '++id',
      customFoods: '++id, name, usedAt',
      recents: 'foodKey, usedAt',
      days: 'date',
      e1rmLog: '++id, date, lift',
    });
  }
}

export const db = new Big3DB();

export const DEFAULT_SETTINGS: Settings = {
  heightCm: 177,
  age: 26,
  sex: 'm',
  goalWeight: 73,
  kcalTarget: 2330,
  proteinG: 175,
  dietStart: logicalDate(),
  dayCutoffHour: 4,
  barKg: 20,
  collarKg: 0,
  has125: true,
  dim: false,
};

export async function getSettings(): Promise<Settings> {
  const row = await db.kv.get('settings');
  return { ...DEFAULT_SETTINGS, ...(row?.value as Partial<Settings> | undefined) };
}
export async function saveSettings(patch: Partial<Settings>) {
  const cur = await getSettings();
  await db.kv.put({ key: 'settings', value: { ...cur, ...patch } });
}

/** First-run setup. Must run outside liveQuery (it writes). */
export async function initDb() {
  if (await db.kv.get('program')) return;
  const p = initialProgram();
  const date = logicalDate();
  await db.transaction('rw', db.kv, db.e1rmLog, async () => {
    await db.kv.put({ key: 'program', value: p });
    await db.e1rmLog.bulkAdd((['squat', 'bench', 'deadlift'] as Lift[]).map((lift) => ({ date, lift, value: p.e1rm[lift] })));
  });
}

export async function getProgram(): Promise<ProgramState> {
  const row = await db.kv.get('program');
  return row ? (row.value as ProgramState) : initialProgram();
}
export async function saveProgram(p: ProgramState) {
  await db.kv.put({ key: 'program', value: p });
}
