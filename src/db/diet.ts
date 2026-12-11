import { db, type Meal, type MealItem, type MealSlot } from './schema';
import { sum, type Food } from '../domain/nutrition';
import type { Nutrients } from '../domain/types';
import { addDays, daysBetween } from '../domain/dates';
import { rollingMean, slopePerDay, type WeightPoint } from '../domain/tdee';

export const mealTotal = (m: Pick<Meal, 'items'>): Nutrients => sum(m.items);

export async function dayTotals(date: string): Promise<{ total: Nutrients; bySlot: Record<MealSlot, Nutrients & { photoId?: number; count: number }> }> {
  const meals = await db.meals.where('date').equals(date).toArray();
  const empty = () => ({ kcal: 0, p: 0, f: 0, c: 0, count: 0 });
  const bySlot = { breakfast: empty(), lunch: empty(), dinner: empty(), snack: empty() } as Record<MealSlot, Nutrients & { photoId?: number; count: number }>;
  for (const m of meals) {
    const t = mealTotal(m);
    const s = bySlot[m.slot];
    s.kcal += t.kcal; s.p += t.p; s.f += t.f; s.c += t.c; s.count += m.items.length;
    if (m.photoId) s.photoId = m.photoId;
  }
  return { total: sum(Object.values(bySlot)), bySlot };
}

/** One meal record per date+slot (created on demand). */
export async function mealFor(date: string, slot: MealSlot): Promise<Meal> {
  const m = await db.meals.where('[date+slot]').equals([date, slot]).first();
  if (m) return m;
  const meal: Meal = { date, slot, items: [], createdAt: Date.now() };
  meal.id = await db.meals.add(meal);
  return meal;
}

export async function addItems(date: string, slot: MealSlot, items: MealItem[]) {
  const m = await mealFor(date, slot);
  await db.meals.update(m.id!, { items: [...m.items, ...items] });
  const now = Date.now();
  for (const it of items) {
    if (!it.foodKey) continue;
    const prev = await db.recents.get(it.foodKey);
    await db.recents.put({ foodKey: it.foodKey, name: it.name, usedAt: now, grams: it.grams, count: (prev?.count ?? 0) + 1 });
  }
}

export async function removeItem(mealId: number, index: number) {
  const m = await db.meals.get(mealId);
  if (!m) return;
  const items = m.items.filter((_, i) => i !== index);
  await db.meals.update(mealId, { items });
}

// ---------- food database ----------
let foodsCache: Food[] | null = null;
export async function loadFoods(): Promise<Food[]> {
  if (foodsCache) return foodsCache;
  const res = await fetch(`${import.meta.env.BASE_URL}foods.json`);
  const data = (await res.json()) as { foods: Food[] };
  foodsCache = data.foods;
  return foodsCache;
}

export async function allFoods(): Promise<Food[]> {
  const [base, custom] = await Promise.all([loadFoods(), db.customFoods.toArray()]);
  const mine: Food[] = custom.filter((c) => c.kind === 'single' && c.per100).map((c) => ({
    id: 'c:' + c.id, name: c.name, per100: c.per100!, unit: c.unit, source: 'custom',
  }));
  return [...mine, ...base.map((f) => ({ ...f, id: 'm:' + f.id }))];
}

// ---------- weight ----------
export async function weightSeries(): Promise<WeightPoint[]> {
  const logs = await db.bodyLogs.toArray();
  return logs.filter((l) => l.weight).map((l) => ({ date: l.date, kg: l.weight! })).sort((a, b) => a.date.localeCompare(b.date));
}

export interface WeightSummary { latest?: WeightPoint; mean7?: number; perWeek?: number; pctPerWeek?: number }
export async function weightSummary(today: string): Promise<WeightSummary> {
  const pts = await weightSeries();
  if (pts.length === 0) return {};
  const latest = pts[pts.length - 1];
  const mean = rollingMean(pts);
  const mean7 = mean[mean.length - 1].kg;
  const recent = pts.filter((p) => daysBetween(p.date, today) < 14 && daysBetween(p.date, today) >= 0);
  if (recent.length < 4 || daysBetween(recent[0].date, today) < 6) return { latest, mean7 };
  const perWeek = slopePerDay(recent) * 7;
  return { latest, mean7, perWeek, pctPerWeek: perWeek / mean7 };
}

export async function intakeDays(from: string, to: string) {
  const [meals, flags] = await Promise.all([db.meals.where('date').between(from, addDays(to, 1)).toArray(), db.days.toArray()]);
  const flagMap = new Map(flags.map((f) => [f.date, f.complete]));
  const byDate = new Map<string, number>();
  meals.forEach((m) => byDate.set(m.date, (byDate.get(m.date) ?? 0) + mealTotal(m).kcal));
  return [...byDate.entries()].map(([date, kcal]) => ({ date, kcal, complete: flagMap.get(date) ?? false }));
}
