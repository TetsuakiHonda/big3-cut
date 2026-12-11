export interface PlateConfig { barKg: number; collarKg: number; has125: boolean }

export interface PlateResult { perSide: number[]; remainder: number; loadable: boolean }

/** Greedy plate breakdown for one side of the bar (IPF plates). */
export function platesFor(totalKg: number, cfg: PlateConfig): PlateResult {
  const stock = [25, 20, 15, 10, 5, 2.5, ...(cfg.has125 ? [1.25] : [])];
  let side = (totalKg - cfg.barKg - cfg.collarKg * 2) / 2;
  if (side < 0) return { perSide: [], remainder: side, loadable: false };
  const perSide: number[] = [];
  for (const p of stock) {
    while (side >= p - 1e-9) { perSide.push(p); side -= p; }
  }
  side = Math.round(side * 1000) / 1000;
  return { perSide, remainder: side, loadable: side === 0 };
}

/** Smallest total-weight step the plate set supports. */
export const stepFor = (cfg: Pick<PlateConfig, 'has125'>) => (cfg.has125 ? 2.5 : 5);
