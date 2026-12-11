import type { ExerciseId } from './types';

export interface ExerciseDef {
  id: ExerciseId;
  name: string;
  short: string;
  repsMin: number;
  repsMax: number;
  increment: number;   // kg added on double progression
  bodyweight?: boolean; // load = added weight (pull-ups) or none (ab wheel)
  noLoad?: boolean;     // reps only
  rest: number;         // seconds
}

export const EXERCISES: Record<ExerciseId, ExerciseDef> = {
  squat: { id: 'squat', name: 'スクワット', short: 'S', repsMin: 1, repsMax: 10, increment: 2.5, rest: 180 },
  bench: { id: 'bench', name: 'ベンチプレス', short: 'B', repsMin: 1, repsMax: 10, increment: 2.5, rest: 180 },
  deadlift: { id: 'deadlift', name: 'デッドリフト', short: 'D', repsMin: 1, repsMax: 10, increment: 2.5, rest: 180 },
  bulgarian: { id: 'bulgarian', name: 'ブルガリアンSQ', short: 'ブルガリアン', repsMin: 8, repsMax: 12, increment: 2, rest: 90 },
  pullup: { id: 'pullup', name: '懸垂', short: '懸垂', repsMin: 6, repsMax: 10, increment: 2.5, bodyweight: true, rest: 90 },
  pressdown: { id: 'pressdown', name: 'ケーブルプレスダウン', short: 'プレスダウン', repsMin: 10, repsMax: 15, increment: 2.5, rest: 90 },
  abwheel: { id: 'abwheel', name: '膝コロ', short: '膝コロ', repsMin: 8, repsMax: 15, increment: 0, noLoad: true, rest: 60 },
  military: { id: 'military', name: 'ミリタリープレス', short: 'ミリタリー', repsMin: 6, repsMax: 10, increment: 2.5, rest: 90 },
  row: { id: 'row', name: 'チェストサポーテッドロウ', short: 'ロウ', repsMin: 8, repsMax: 12, increment: 2.5, rest: 90 },
  rdl: { id: 'rdl', name: 'ルーマニアンDL', short: 'RDL', repsMin: 6, repsMax: 8, increment: 2.5, rest: 120 },
};

export const exName = (id: ExerciseId) => EXERCISES[id].name;
