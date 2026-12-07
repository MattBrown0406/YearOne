import { addDays, diffDays, dow, fmtShort, parse, pl, type DateStr } from './dates';
import { apptsOn, attendance, MISSED, meetsOn, weekStart, weekStats } from './plan';
import { sleepSign, weekSleep, type Night } from './sleep';
import type { AppState, Med } from './types';

// ---------------------------------------------------------------------------------------------------------------
// Personal warning signs. The person picks their own on a clear day. Year One watches the ones it can see in their
// own records, only on this phone; the rest the person checks off in the weekly review or any time.

export type Sign = { k: string; label: string; auto: boolean; sub: string };

export const SIGNS: Sign[] = [
  { k: 'calls', label: 'I stop calling people', auto: true, sub: 'No real talk with anyone in your Seven for 5 days.' },
  { k: 'meetings', label: 'I skip meetings', auto: true, sub: 'No meeting logged in the last 7 days.' },
  { k: 'plan', label: 'My plan starts falling off', auto: true, sub: "This week's plan under 60%, and lower than last week." },
  { k: 'checkins', label: 'I stop checking in', auto: true, sub: 'No check-in on 2 of the last 3 days.' },
  { k: 'nights', label: 'Obsessive thoughts come at night, or more often', auto: true, sub: 'Opening Not Alone late at night, or 3 or more times in 3 days.' },
  { k: 'meds', label: 'I miss doses', auto: true, sub: 'Two or more doses not ticked off in the last 3 days.' },
  { k: 'appts', label: 'I miss appointments', auto: true, sub: 'An appointment missed in the last week. Moved or cancelled ones don\'t count.' },
  { k: 'isolate', label: 'Isolating, staying in, avoiding people', auto: false, sub: '' },
  { k: 'romance', label: 'Remembering only the good times, or "just once" thinking', auto: false, sub: '' },
  { k: 'sleep', label: 'Not sleeping, or sleeping all day', auto: false, sub: 'If you connect Apple Health, Year One watches this too, on this phone only.' },
  { k: 'anger', label: 'Resentment or anger building', auto: false, sub: '' },
  { k: 'old', label: 'Around old places or old friends from using', auto: false, sub: '' },
  { k: 'secrets', label: 'Small lies, keeping secrets', auto: false, sub: '' },
  { k: 'stress', label: 'Money, work or relationship stress piling up', auto: false, sub: '' },
  { k: 'empty', label: 'Skipping meals, running on empty', auto: false, sub: '' },
];

export const signOf = (k: string) => SIGNS.find((x) => x.k === k);

/** How many of the person's signs showing at once makes it a pattern worth a gentle word. */
export const PATTERN = 2;

const hourOf = (iso: string) => new Date(iso).getHours();

/** The person's own signs that are showing now, each with what the app saw. */
export function activeSigns(s: AppState, today: DateStr, now: number = Date.now(), nights?: Night[] | null): { k: string; label: string; why: string }[] {
  const mine = new Set(s.warn.signs);
  const out: { k: string; label: string; why: string }[] = [];
  const add = (k: string, why: string) => { if (mine.has(k)) out.push({ k, label: signOf(k)!.label, why }); };
  const joined = diffDays(s.startDate, today);
  const known = (d: DateStr) => diffDays(s.startDate, d) >= 0;

  // Calls: someone in the Seven, but no real talk in 5 days.
  if (s.seven.length && joined >= 5) {
    const last = s.seven.map((p) => p.last).filter(Boolean).sort().pop() as DateStr | undefined;
    const gap = last ? diffDays(last, today) : joined;
    if (gap >= 5) add('calls', last ? `No call logged in ${pl(gap, 'day')}` : 'No call logged yet');
  }
  // Meetings: none in the last 7 days.
  if (s.plan.meet.target > 0 && joined >= 7) {
    let m = 0;
    for (let i = 0; i < 7; i++) m += meetsOn(s, addDays(today, -i));
    if (m === 0) add('meetings', 'No meeting logged this past week');
  }
  // Plan: four or more days into the plan week, under 60% and below last week.
  const w0 = weekStart(s, today);
  if (diffDays(w0, today) >= 3 && diffDays(s.startDate, w0) >= 7) {
    const cur = weekStats(s, w0, today).score;
    const prevW = addDays(w0, -7);
    const prev = s.wkScores[prevW] ?? weekStats(s, prevW, addDays(w0, -1)).score;
    if (cur < 60 && cur < prev) add('plan', `Plan at ${cur}% this week, down from ${prev}%`);
  }
  // Check-ins: missed on 2 of the last 3 days.
  let missed = 0;
  for (let i = 1; i <= 3; i++) {
    const d = addDays(today, -i);
    if (known(d) && !s.days[d]?.in && !s.days[d]?.lapse) missed++;
  }
  if (missed >= 2) add('checkins', `No check-in on ${missed} of the last 3 days`);
  // Nights: Not Alone after 10 pm or before 5 am this week, or 3+ times in 3 days.
  const week = s.rides.filter((r) => now - Date.parse(r.at) < 7 * 864e5);
  const late = week.filter((r) => { const h = hourOf(r.at); return h >= 22 || h < 5; }).length;
  const recent = s.rides.filter((r) => now - Date.parse(r.at) < 3 * 864e5).length;
  if (late || recent >= 3) add('nights', late ? `Opened Not Alone late at night ${pl(late, 'time')} this week` : `Opened Not Alone ${recent} times in 3 days`);
  // Doses: 2+ not ticked off in the last 3 days.
  let doses = 0;
  for (let i = 1; i <= 3; i++) {
    const d = addDays(today, -i);
    if (!known(d)) continue;
    s.plan.meds.forEach((m) => { if (!m.from || diffDays(m.from, d) >= 0) m.times.forEach((_, k) => { if (!s.plog[d]?.[`${m.id}_${k}`]) doses++; }); });
  }
  if (doses >= 2) add('meds', `${pl(doses, 'dose')} not ticked off in the last 3 days`);
  // Appointments: one the person said they missed this past week, or one left unanswered for 3 days or more.
  let missedAppts = 0;
  for (let i = 1; i <= 7; i++) {
    const d = addDays(today, -i);
    if (!known(d)) continue;
    apptsOn(s, d).forEach(({ v }) => { if (v === MISSED || (v === undefined && i >= 3)) missedAppts++; });
  }
  if (missedAppts) add('appts', `${pl(missedAppts, 'appointment')} missed this past week`);
  // Sleep, when Apple Health is connected (worked out on this phone only).
  const sl = nights && nights.length ? sleepSign(nights, today) : null;
  if (sl) add('sleep', sl.why);

  // What the person reported themselves in the last 7 days (their latest report counts).
  const reports = Object.keys(s.warn.self).filter((d) => diffDays(d, today) >= 0 && diffDays(d, today) < 7).sort();
  const latest = reports.length ? s.warn.self[reports[reports.length - 1]] : [];
  latest.forEach((k) => { const g = signOf(k); if (g && !g.auto && !out.some((x) => x.k === k)) add(k, 'You noticed this'); });
  return out;
}

/** Show the warning card today? Only when enough of the person's own signs show, and not snoozed or on a return-to-use day. */
export function warningDue(s: AppState, today: DateStr, now: number = Date.now(), nights?: Night[] | null) {
  if (!s.warn.signs.length || s.days[today]?.lapse) return null;
  if (s.warn.snooze && diffDays(today, s.warn.snooze) >= 0) return null;
  const a = activeSigns(s, today, now, nights);
  return a.length >= PATTERN ? a : null;
}

export const warnMessage = (name: string, signs: { label: string }[]) =>
  `Hi, it's ${name}. Some of my warning signs are showing up (${signs.map((x) => x.label.toLowerCase()).join('; ')}). We agreed I'd let you know. Could you check in with me?`;

// ---------------------------------------------------------------------------------------------------------------
// The weekly review: Sundays (or Monday, if Sunday got away).

/** The Sunday the review is for, if one is due today and not done yet. */
export function reviewDue(s: AppState, today: DateStr): DateStr | null {
  const d = dow(today);
  const sunday = d === 0 ? today : d === 1 ? addDays(today, -1) : null;
  if (!sunday || diffDays(s.startDate, sunday) < 3) return null;
  return s.reviews.some((r) => r.w === sunday) ? null : sunday;
}

/** The Sunday a review started today covers: yesterday on a Monday (last week just ended), otherwise this week's Sunday (today or coming up). */
export const reviewWeek = (today: DateStr) => (dow(today) === 1 ? addDays(today, -1) : addDays(today, (7 - dow(today)) % 7));

export type WeekNumbers = {
  from: DateStr; to: DateStr;
  kept: number; checkins: number; meetings: number; people: number; ridden: number; plan: number; meds: number | null;
  /** Appointments that happened (moved or cancelled ones aside) and how many the person went to. */
  appts: { due: number; went: number };
  /** Average minutes asleep a night, when Apple Health is connected on this phone. */
  sleep: number | null;
};

/** The seven days ending on `to` (a Sunday, or today), in numbers. */
export function weekNumbers(s: AppState, to: DateStr, today: DateStr, nights?: Night[] | null): WeekNumbers {
  const end = diffDays(to, today) >= 0 ? to : today;
  const from = addDays(to, -6);
  let kept = 0, checkins = 0, meetings = 0, dosesDue = 0, dosesTaken = 0;
  for (let d = from; diffDays(d, end) >= 0; d = addDays(d, 1)) {
    if (s.kept[d]) kept++;
    if (s.days[d]?.in && !s.days[d]?.lapse) checkins++;
    meetings += meetsOn(s, d);
    s.plan.meds.forEach((m) => { if (!m.from || diffDays(m.from, d) >= 0) m.times.forEach((_, k) => { dosesDue++; if (s.plog[d]?.[`${m.id}_${k}`]) dosesTaken++; }); });
  }
  const people = s.seven.filter((p) => p.last && diffDays(from, p.last) >= 0 && diffDays(p.last, end) >= 0).length;
  // Local midnight, built from parts: a date-time string without an offset isn't parsed the same everywhere.
  const t0 = parse(from).getTime();
  const t1 = parse(addDays(end, 1)).getTime();
  const ridden = s.rides.filter((r) => { const t = Date.parse(r.at); return t >= t0 && t < t1; }).length;
  const plan = weekStats(s, weekStart(s, end), end).score;
  const ap = attendance(s, from, end);
  return { from, to, kept, checkins, meetings, people, ridden, plan, meds: dosesDue ? Math.round((dosesTaken / dosesDue) * 100) : null, appts: { due: ap.due, went: ap.went }, sleep: nights ? weekSleep(nights, end) : null };
}

// ---------------------------------------------------------------------------------------------------------------
// The weekly summary the person chooses to send (a Contract term).

export const SUM_FIELDS: [string, string][] = [
  ['kept', 'Days kept'],
  ['checkins', 'Sober check-ins'],
  ['meetings', 'Meetings'],
  ['plan', 'Plan score'],
  ['meds', 'Medication taken'],
  ['appts', 'Appointments kept'],
  ['people', 'People I talked with'],
];

export function parseSum(v: string): { to: string; fields: string[] } {
  const [to = '', f = ''] = v.split('|');
  return { to, fields: f.split(',').filter((x) => SUM_FIELDS.some(([k]) => k === x)) };
}
export const formatSum = (to: string, fields: string[]) => (to && fields.length ? `${to}|${SUM_FIELDS.map(([k]) => k).filter((k) => fields.includes(k)).join(',')}` : '');

/** The text of the weekly summary, with only the fields the Contract shares. Never anything else. */
export function summaryText(s: AppState, to: DateStr, today: DateStr, fields: string[]): string {
  const n = weekNumbers(s, to, today);
  const days = diffDays(n.from, diffDays(to, today) >= 0 ? to : today) + 1;
  const parts: string[] = [];
  if (fields.includes('kept')) parts.push(`${n.kept} of ${days} days kept`);
  if (fields.includes('checkins')) parts.push(`${n.checkins} sober check-in${n.checkins === 1 ? '' : 's'}`);
  if (fields.includes('meetings')) parts.push(pl(n.meetings, 'meeting'));
  if (fields.includes('plan')) parts.push(`plan ${n.plan}%`);
  if (fields.includes('meds') && n.meds !== null) parts.push(`medication ${n.meds}% taken`);
  if (fields.includes('appts') && n.appts.due) parts.push(`went to ${n.appts.went} of ${pl(n.appts.due, 'appointment')}`);
  if (fields.includes('people')) parts.push(`talked with ${n.people === 1 ? '1 person' : `${n.people} people`} in my Seven`);
  const name = s.profile.name.trim() || 'me';
  return `Weekly update from ${name}, ${fmtShort(n.from)} to ${fmtShort(diffDays(to, today) >= 0 ? to : today)}: ${parts.join(' · ')}.`;
}

// ---------------------------------------------------------------------------------------------------------------
// Medication refills: a heads-up 5 days and 2 days ahead, so there's never a gap.

export function refillsDue(s: AppState, today: DateStr): { m: Med; left: number }[] {
  return s.plan.meds
    .map((m) => ({ m, left: diffDays(today, m.refill) }))
    .filter((x) => x.left <= 5)
    .sort((a, b) => a.left - b.left);
}

export const refillLabel = (left: number) =>
  left < 0 ? `Refill overdue by ${pl(-left, 'day')}` : left === 0 ? 'Refill due today' : `Refill due in ${pl(left, 'day')}`;

// ---------------------------------------------------------------------------------------------------------------
// "Are you safe right now?": asked when Not Alone opens late at night or more than once in a day.

export function askSafe(s: AppState, today: DateStr, now: Date = new Date()): boolean {
  const h = now.getHours();
  if (h >= 22 || h < 5) return true;
  return s.rides.some((r) => { const d = new Date(r.at); return diffDays(today, toDate(d)) === 0; });
}

const toDate = (d: Date): DateStr => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
