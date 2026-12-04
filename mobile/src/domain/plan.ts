import { addDays, diffDays, dow, tmin, type DateStr } from './dates';
import type { AppState, Plan } from './types';

export type DueItem = { key: string; kind: string; label: string; sub: string; time: string };

/** First day of the plan week containing `date` (weeks run in 7-day blocks from the start date). */
export const weekStart = (s: AppState, date: DateStr): DateStr => addDays(s.startDate, Math.floor(diffDays(s.startDate, date) / 7) * 7);

const counts = (date: DateStr, from?: DateStr) => !from || diffDays(from, date) >= 0;

/** Has a weekly item been done in date's week, up to and including date? */
export function weekHas(s: AppState, id: string, date: DateStr): DateStr | null {
  const w0 = weekStart(s, date);
  for (let d = w0; diffDays(d, date) >= 0; d = addDays(d, 1)) if (s.plog[d]?.[id]) return d;
  return null;
}

/** Everything on the plan for `date`. */
export function due(s: AppState, date: DateStr): DueItem[] {
  const P = s.plan;
  const w = dow(date);
  const out: DueItem[] = [];
  P.meds.forEach((m) => {
    if (counts(date, m.from)) m.times.forEach((tm, k) => out.push({ key: `${m.id}_${k}`, kind: 'Medication', label: m.n, sub: tm, time: tm }));
  });
  if (P.meet.home && P.meet.hday === w) out.push({ key: 'home', kind: 'Meeting', label: `Home group: ${P.meet.home}`, sub: P.meet.htime, time: P.meet.htime });
  P.ther.forEach((x) => {
    if (x.day === w && counts(date, x.from)) out.push({ key: x.id, kind: x.k || 'Session', label: x.n, sub: x.time, time: x.time });
  });
  P.svc.forEach((x) => {
    if (!counts(date, x.from)) return;
    const doneOn = weekHas(s, x.id, date);
    if (x.day === w || (x.day === -1 && (doneOn === null || doneOn === date))) {
      out.push({ key: x.id, kind: 'Service', label: x.n, sub: [x.w, x.time].filter(Boolean).join(' · '), time: x.time });
    }
  });
  return out;
}

export const meetsOn = (s: AppState, date: DateStr) => {
  const l = s.plog[date] || {};
  return (l.home ? 1 : 0) + (l.xm || 0);
};

export type WeekStats = {
  meet: [number, number];
  ther: [number, number];
  meds: [number, number];
  svc: [number, number];
  inp: [number, number];
  score: number;
  partial: boolean;
};

/** A week's plan score. Items count only from the day they were added, so editing the plan never rewrites the past. */
export function weekStats(s: AppState, w0: DateStr, todayStr: DateStr): WeekStats {
  const P: Plan = s.plan;
  const lastDay = addDays(w0, 6);
  const end = diffDays(lastDay, todayStr) >= 0 ? lastDay : todayStr;
  let m = 0, th = 0, thT = 0, md = 0, mdT = 0, sv = 0;
  for (let d = w0; diffDays(d, end) >= 0; d = addDays(d, 1)) {
    const l = s.plog[d] || {};
    m += meetsOn(s, d);
    P.ther.forEach((x) => { if (l[x.id]) th++; });
    P.meds.forEach((x) => { if (counts(d, x.from)) x.times.forEach((_, k) => { mdT++; if (l[`${x.id}_${k}`]) md++; }); });
  }
  for (let d = w0; diffDays(d, lastDay) >= 0; d = addDays(d, 1)) P.ther.forEach((x) => { if (x.day === dow(d) && counts(d, x.from)) thT++; });
  const svDue = (x: Plan['svc'][number]) => {
    if (!counts(lastDay, x.from)) return false;
    if (x.day === -1) return true;
    for (let d = w0; diffDays(d, lastDay) >= 0; d = addDays(d, 1)) if (dow(d) === x.day && counts(d, x.from)) return true;
    return false;
  };
  const svT = P.svc.filter(svDue).length;
  P.svc.forEach((x) => { if (svDue(x)) { const h = weekHas(s, x.id, end); if (h && diffDays(w0, h) >= 0) sv++; } });
  const inp = m + th + sv;
  const parts = ([[m, P.meet.target], [th, thT], [md, mdT], [sv, svT], [inp, P.inTarget]] as [number, number][]).filter(([, T]) => T > 0);
  const score = Math.round((parts.reduce((a, [d, T]) => a + Math.min(1, d / T), 0) / (parts.length || 1)) * 100);
  return { meet: [m, P.meet.target], ther: [th, thT], meds: [md, mdT], svc: [sv, svT], inp: [inp, P.inTarget], score, partial: diffDays(end, lastDay) > 0 };
}

/** Share of doses taken over the last n days (only since the medication was added). */
export function medAdherence(s: AppState, id: string, todayStr: DateStr, n = 30): number {
  const m = s.plan.meds.find((x) => x.id === id);
  if (!m) return 0;
  let d = 0, T = 0;
  for (let i = n - 1; i >= 0; i--) {
    const day = addDays(todayStr, -i);
    if (!counts(day, m.from)) continue;
    m.times.forEach((_, k) => { T++; if (s.plog[day]?.[`${m.id}_${k}`]) d++; });
  }
  return T ? Math.round((d / T) * 100) : 0;
}

/** A kept day: checked in sober and every item on that day's plan done. */
export const dayKept = (s: AppState, date: DateStr) => {
  const d = s.days[date] || {};
  return !!d.in && !d.lapse && due(s, date).every((it) => (s.plog[date] || {})[it.key]);
};

/** The first clock time in a string like "Riverside Food Bank · 9:00 am". */
export const firstTime = (str: string) => tmin((str.match(/\d{1,2}:\d{2}\s*[ap]m/i) || [])[0]);
