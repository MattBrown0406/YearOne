import { addDays, diffDays, toStr, type DateStr } from './dates';

/**
 * Sleep from Apple Health, worked out and kept on this phone only (never synced or shared). A night belongs to the
 * day the person wakes up: sleep that ends between noon the day before and noon that day.
 */
export type Night = { date: DateStr; mins: number };
export type Interval = { start: number; end: number };

/** Merge overlapping intervals (an Apple Watch and the phone both recording the same night count it once). */
export function mergeIntervals(xs: Interval[]): Interval[] {
  const s = xs.filter((x) => x.end > x.start).sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  s.forEach((x) => {
    const last = out[out.length - 1];
    if (last && x.start <= last.end) last.end = Math.max(last.end, x.end);
    else out.push({ ...x });
  });
  return out;
}

/** Asleep intervals (any sleep stage, not "in bed" or "awake") → minutes asleep per night. */
export function nightsFrom(asleep: Interval[]): Night[] {
  const by = new Map<DateStr, number>();
  mergeIntervals(asleep).forEach((x) => {
    // The wake-up day: the end time pushed forward 12 hours, so anything ending before noon belongs to that day
    // and an afternoon nap ending after noon belongs to the next.
    const date = toStr(new Date(x.end + 12 * 3600e3));
    by.set(date, (by.get(date) || 0) + Math.round((x.end - x.start) / 60000));
  });
  return [...by.entries()].map(([date, mins]) => ({ date, mins })).sort((a, b) => a.date.localeCompare(b.date));
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

export const hm = (mins: number) => `${Math.floor(mins / 60)}h ${String(Math.round(mins % 60)).padStart(2, '0')}m`;

/**
 * Is sleep a warning sign right now? Looks at the last three nights against the person's own usual (the median
 * of the 4 weeks before). Short: two of the three under 6 hours, or 90 minutes or more under their usual.
 * Long: two of the three over 11 hours ("sleeping all day"). Needs at least two of the last three nights recorded.
 */
export function sleepSign(nights: Night[], today: DateStr): { why: string } | null {
  const by = new Map(nights.map((n) => [n.date, n.mins]));
  const last = [0, 1, 2].map((i) => by.get(addDays(today, -i))).filter((v): v is number => v !== undefined);
  if (last.length < 2) return null;
  const before = nights.filter((n) => { const g = diffDays(n.date, today); return g >= 3 && g < 31; }).map((n) => n.mins);
  const usual = before.length >= 7 ? median(before) : null;
  const short = last.filter((m) => m < 360 || (usual !== null && m <= usual - 90)).length;
  const long = last.filter((m) => m > 660).length;
  const avg = Math.round(last.reduce((a, b) => a + b, 0) / last.length);
  if (short >= 2) return { why: `About ${hm(avg)} a night lately${usual !== null ? `, against your usual ${hm(usual)}` : ''}` };
  if (long >= 2) return { why: `Over 11 hours a night lately (about ${hm(avg)})` };
  return null;
}

/** Average sleep over the seven nights ending on `to` (null with fewer than three recorded). */
export function weekSleep(nights: Night[], to: DateStr): number | null {
  const xs = nights.filter((n) => { const g = diffDays(n.date, to); return g >= 0 && g < 7; }).map((n) => n.mins);
  return xs.length >= 3 ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
}
