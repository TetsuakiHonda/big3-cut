const pad = (n: number) => String(n).padStart(2, '0');

export const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** "Logical" date: before the cut-off hour (default 4:00) still counts as the previous day. */
export function logicalDate(now = new Date(), cutoffHour = 4): string {
  const d = new Date(now.getTime() - cutoffHour * 3600_000);
  return ymd(d);
}

export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseYmd(b).getTime() - parseYmd(a).getTime()) / 86400_000);
}

export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}

const WD = ['日', '月', '火', '水', '木', '金', '土'];
export function jpDate(s: string, withWeekday = true): string {
  const d = parseYmd(s);
  return `${d.getMonth() + 1}月${d.getDate()}日${withWeekday ? ' ' + WD[d.getDay()] : ''}`;
}
