import { addDays, diffDays, dow, tmin, type DateStr } from './dates';
import type { AppState, Plan, Therapy } from './types';

/** `appt`: an appointment, answered "I went", "Moved or cancelled" or "I didn't go" rather than ticked. */
export type DueItem = { key: string; kind: string; label: string; sub: string; time: string; appt?: boolean };

/**
 * What a plan log value means. 1: done (or "I went"). 2: an appointment that was moved or cancelled, which
 * counts as handled for the day but isn't attendance. 0: "I didn't go" (said out loud, so it isn't asked again).
 */
export const DONE = 1;
export const EXCUSED = 2;
export const MISSED = 0;
export const isDone = (v: number | undefined) => v === DONE || v === EXCUSED;

/** Appointment types. Treatment types count toward a program's aftercare measures; the rest are the person's own. */
export const APPT_TYPES = ['Therapy', 'Counseling', 'IOP or group', 'PHP (day treatment)', 'Psychiatry', 'Medication clinic', 'Case management', 'Peer coach', 'Doctor', 'Probation or parole', 'Court', 'Other'];
export const TREATMENT = new Set(['Therapy', 'Counseling', 'IOP or group', 'PHP (day treatment)', 'Psychiatry', 'Medication clinic', 'Case management', 'Peer coach']);
export const isTreatment = (x: Therapy) => TREATMENT.has(x.k);

export const REPEATS: [NonNullable<Therapy['rep']>, string][] = [['once', 'Once'], ['weekly', 'Weekly'], ['twice', 'Twice a week'], ['biweekly', 'Every other week'], ['monthly', 'Monthly']];

const lastOfMonth = (y: number, m: number) => new Date(y, m + 1, 0).getDate();

/** Is this appointment on `date`? (Not before it was added, and not before its first date.) */
export function occursOn(x: Therapy, date: DateStr): boolean {
  if (x.from && diffDays(x.from, date) < 0) return false;
  if (x.until && diffDays(date, x.until) < 0) return false;
  const rep = x.rep || 'weekly';
  if (rep === 'weekly') return dow(date) === x.day;
  if (rep === 'twice') return (x.days || [x.day]).includes(dow(date));
  if (!x.date) return false;
  const g = diffDays(x.date, date);
  if (rep === 'once') return g === 0;
  if (g < 0) return false;
  if (rep === 'biweekly') return g % 14 === 0;
  // monthly: the same day of the month, or the month's last day when the month is shorter
  const [, , d0] = x.date.split('-').map(Number);
  const [y, m, d] = date.split('-').map(Number);
  return d === Math.min(d0, lastOfMonth(y, m - 1));
}

/** Still on the plan: not ended. (One ended today still happens today, but its replacement is what's listed.) */
export const current = (x: Therapy) => !x.until;

/** Has the person answered this appointment on or before `today`? */
const hasHistory = (s: AppState, id: string, today: DateStr) => Object.keys(s.plog).some((d) => diffDays(d, today) >= 0 && s.plog[d]?.[id] !== undefined);

/**
 * Take an appointment off the plan. One with answers already is ended (kept for the record: calendar, weekly
 * scores, what a program was sent); one never answered is simply removed. Mutates `s` (use inside update()).
 */
export function endAppointment(s: AppState, id: string, today: DateStr) {
  const x = s.plan.ther.find((y) => y.id === id);
  if (!x) return;
  if (!hasHistory(s, id, today)) { s.plan.ther = s.plan.ther.filter((y) => y.id !== id); return; }
  const answeredToday = s.plog[today]?.[id] !== undefined;
  x.until = answeredToday ? today : addDays(today, -1);
}

const scheduleKey = (x: Therapy) => JSON.stringify([x.rep || 'weekly', x.rep === 'twice' ? x.days : x.rep === 'weekly' || !x.rep ? x.day : null, x.rep && x.rep !== 'weekly' && x.rep !== 'twice' ? x.date : null]);

/**
 * Save an edited appointment. Name, type, time and place change in place. A different schedule ends the old one
 * (keeping its history) and starts a new one from today, or tomorrow if today's was already answered.
 */
export function saveAppointment(s: AppState, x: Therapy, today: DateStr, edit?: Therapy) {
  if (!edit) { s.plan.ther.push(x); return; }
  const old = s.plan.ther.find((y) => y.id === edit.id);
  if (!old || scheduleKey(old) === scheduleKey(x) || !hasHistory(s, old.id, today)) {
    s.plan.ther = s.plan.ther.map((y) => (y.id === edit.id ? { ...x, id: edit.id, until: undefined } : y));
    return;
  }
  const answeredToday = s.plog[today]?.[old.id] !== undefined;
  old.until = answeredToday ? today : addDays(today, -1);
  const start = answeredToday ? addDays(today, 1) : today;
  s.plan.ther.push({ ...x, id: `${old.id}r${Date.now().toString(36)}`, from: x.date && diffDays(start, x.date) > 0 ? x.date : start, until: undefined });
}

/** "Tuesdays", "Mon and Thu", "Every other Wed", "Monthly on the 15th", "Mar 3". */
export function repeatLabel(x: Therapy): string {
  const rep = x.rep || 'weekly';
  if (rep === 'weekly') return `${DOW_LONG[x.day]}s`;
  if (rep === 'twice') return (x.days || [x.day]).map((d) => DOW_SHORT[d]).join(' and ');
  if (!x.date) return '';
  if (rep === 'biweekly') return `Every other ${DOW_LONG[dow(x.date)]}`;
  if (rep === 'monthly') { const n = Number(x.date.slice(8)); return `Monthly on the ${n}${ord(n)}`; }
  return new Date(Number(x.date.slice(0, 4)), Number(x.date.slice(5, 7)) - 1, Number(x.date.slice(8))).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
}
const DOW_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DOW_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ord = (n: number) => (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');

/** The next date this appointment happens, from `from` on (looks up to a year ahead). */
export function nextOn(x: Therapy, from: DateStr): DateStr | null {
  for (let i = 0; i < 400; i++) { const d = addDays(from, i); if (occursOn(x, d)) return d; }
  return null;
}

/** Appointments on a date, with what the person said about each (undefined when not answered yet). */
export function apptsOn(s: AppState, date: DateStr): { x: Therapy; v: number | undefined }[] {
  return s.plan.ther.filter((x) => occursOn(x, date)).map((x) => ({ x, v: s.plog[date]?.[x.id] }));
}

/** Recent appointments (yesterday and the day before) nobody answered yet: "Did you make it?" */
export function unanswered(s: AppState, today: DateStr): { date: DateStr; x: Therapy }[] {
  const out: { date: DateStr; x: Therapy }[] = [];
  for (let i = 1; i <= 2; i++) {
    const d = addDays(today, -i);
    if (diffDays(s.startDate, d) < 0) continue;
    apptsOn(s, d).forEach(({ x, v }) => { if (v === undefined) out.push({ date: d, x }); });
  }
  return out;
}

/** Appointments between two dates: how many happened (moved or cancelled ones aside) and how many the person went to. */
export function attendance(s: AppState, from: DateStr, to: DateStr, only?: (x: Therapy) => boolean): { due: number; went: number; missed: number } {
  let due = 0, went = 0, missed = 0;
  for (let d = from; diffDays(d, to) >= 0; d = addDays(d, 1)) {
    apptsOn(s, d).forEach(({ x, v }) => {
      if (only && !only(x)) return;
      if (v === EXCUSED) return;
      due++;
      if (v === DONE) went++;
      else missed++;
    });
  }
  return { due, went, missed };
}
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
    if (occursOn(x, date)) out.push({ key: x.id, kind: x.k || 'Session', label: x.n, sub: [x.time, x.w].filter(Boolean).join(' · '), time: x.time, appt: true });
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
  let m = 0, th = 0, thT = 0, md = 0, mdT = 0, sv = 0, ev = 0;
  for (let d = w0; diffDays(d, end) >= 0; d = addDays(d, 1)) {
    const l = s.plog[d] || {};
    m += meetsOn(s, d);
    ev += Object.keys(l).filter((k) => k.startsWith('ev_') && l[k]).length; // alumni events checked in at
    P.ther.forEach((x) => { if (occursOn(x, d) && l[x.id] === DONE) th++; });
    P.meds.forEach((x) => { if (counts(d, x.from)) x.times.forEach((_, k) => { mdT++; if (l[`${x.id}_${k}`]) md++; }); });
  }
  for (let d = w0; diffDays(d, lastDay) >= 0; d = addDays(d, 1)) P.ther.forEach((x) => { if (occursOn(x, d) && s.plog[d]?.[x.id] !== EXCUSED) thT++; });
  const svDue = (x: Plan['svc'][number]) => {
    if (!counts(lastDay, x.from)) return false;
    if (x.day === -1) return true;
    for (let d = w0; diffDays(d, lastDay) >= 0; d = addDays(d, 1)) if (dow(d) === x.day && counts(d, x.from)) return true;
    return false;
  };
  const svT = P.svc.filter(svDue).length;
  P.svc.forEach((x) => { if (svDue(x)) { const h = weekHas(s, x.id, end); if (h && diffDays(w0, h) >= 0) sv++; } });
  const inp = m + th + sv + ev;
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

/**
 * A kept day: checked in sober and every item on that day's plan done. A service set for "any day" this week is shown
 * every day until it's done, but it's due once a week (the weekly score counts it), so it never holds back a day.
 */
export const dayKept = (s: AppState, date: DateStr) => {
  const d = s.days[date] || {};
  const anyDay = new Set(s.plan.svc.filter((x) => x.day === -1).map((x) => x.id));
  return !!d.in && !d.lapse && due(s, date).every((it) => anyDay.has(it.key) || isDone((s.plog[date] || {})[it.key]));
};

/** The first clock time in a string like "Riverside Food Bank · 9:00 am". */
export const firstTime = (str: string) => tmin((str.match(/\d{1,2}:\d{2}\s*[ap]m/i) || [])[0]);
