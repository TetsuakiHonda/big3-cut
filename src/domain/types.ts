export type Lift = 'squat' | 'bench' | 'deadlift';
export const LIFTS: Lift[] = ['squat', 'bench', 'deadlift'];

export type ExerciseId =
  | Lift
  | 'bulgarian' | 'pullup' | 'pressdown' | 'abwheel'
  | 'military' | 'row' | 'rdl';

export type DayId = 1 | 2 | 3 | 4; // 4 = 追加日
export type SetKind = 'warmup' | 'top' | 'work';
export type Shift = 'day' | 'night' | 'post' | 'off'; // 日勤/当直/明け/休み

export interface PlannedSet {
  kind: SetKind;
  kg: number;
  reps: number;          // target reps (upper bound for rep ranges)
  repsMin?: number;      // lower bound of rep range (accessories)
  rpe?: number;          // target RPE
}

export interface PlannedExercise {
  exerciseId: ExerciseId;
  role: 'main' | 'accessory';
  /** main lift prescription type, used for offset adjustments */
  pattern?: 'heavy' | 'light' | 'volume' | 'deload' | 'peak' | 'extra';
  pct?: number;          // % of e1RM shown in header
  sets: PlannedSet[];
  note?: string;
}

export interface ProgramState {
  e1rm: Record<Lift, number>;
  block: number;
  week: number;                 // 1..4 (one rotation = one week)
  doneDays: (1 | 2 | 3)[];      // rotation days completed in the current week
  offsets: Record<Lift, number>; // in-block kg adjustments
  pendingDown: Record<Lift, boolean>;
  blockStartE1rm: Record<Lift, number>;
}

export interface Readiness {
  sleep: 4 | 5 | 6 | 7 | 8;     // 4 = "〜4h", 8 = "8h〜"
  fatigue: 1 | 2 | 3 | 4 | 5;
  shift: Shift;
}

export interface LoggedSet {
  exerciseId: ExerciseId;
  kind: SetKind;
  kg: number;
  reps: number;
  rpe?: number;
  done: boolean;
  plannedReps: number;
  plannedRpe?: number;
}

export interface Settings {
  heightCm: number;
  age: number;
  sex: 'm' | 'f';
  goalWeight: number;
  kcalTarget: number;
  proteinG: number;
  dietStart: string;            // YYYY-MM-DD
  dayCutoffHour: number;
  barKg: number;
  collarKg: number;             // per collar
  has125: boolean;
  dim: boolean;
  competitionDate?: string;
  lastBackupAt?: number;
  accessoryOverrides?: Partial<Record<ExerciseId, string>>; // display-name overrides
}

export interface Nutrients { kcal: number; p: number; f: number; c: number }
