import type { Nutrients } from './types';

export interface Food {
  id: string;
  name: string;
  kana?: string;          // reading / aliases for search
  per100: Nutrients;
  unit?: { label: string; grams: number }; // e.g. 1個 = 50g
  source?: 'mext8' | 'seed' | 'custom';
}

export const ZERO: Nutrients = { kcal: 0, p: 0, f: 0, c: 0 };

export function scale(n: Nutrients, grams: number): Nutrients {
  const k = grams / 100;
  return { kcal: n.kcal * k, p: n.p * k, f: n.f * k, c: n.c * k };
}
export function sum(list: Nutrients[]): Nutrients {
  return list.reduce((a, b) => ({ kcal: a.kcal + b.kcal, p: a.p + b.p, f: a.f + b.f, c: a.c + b.c }), { ...ZERO });
}

/** Daily macro targets. Protein fixed, fat 25% (min 55 g), carbs the rest. */
export function macroTargets(kcal: number, proteinG: number): Nutrients {
  const f = Math.max(55, (kcal * 0.25) / 9);
  const c = Math.max(0, (kcal - proteinG * 4 - f * 9) / 4);
  return { kcal, p: proteinG, f: Math.round(f), c: Math.round(c) };
}

/** Mifflin–St Jeor BMR. */
export function bmr(weightKg: number, heightCm: number, age: number, sex: 'm' | 'f'): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'm' ? 5 : -161);
}

// ----- search normalisation (hiragana/katakana/width-insensitive) -----
export function normalize(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[ァ-ヶ]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0x60))
    .replace(/[\s　・,，、()（）［］\[\]<>＜＞「」]/g, '');
}

export function searchFoods(foods: Food[], q: string, limit = 40): Food[] {
  const nq = normalize(q);
  if (!nq) return [];
  const scored: [number, Food][] = [];
  for (const f of foods) {
    const hay = normalize(f.name + (f.kana ?? ''));
    const idx = hay.indexOf(nq);
    if (idx < 0) continue;
    scored.push([idx + hay.length * 0.01 + (f.source === 'custom' ? -5 : 0), f]);
  }
  return scored.sort((a, b) => a[0] - b[0]).slice(0, limit).map((x) => x[1]);
}
