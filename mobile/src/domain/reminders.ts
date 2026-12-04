import { diffDays, tfmt, tmin, type DateStr } from './dates';
import { MEDALS } from './milestones';
import { due, firstTime } from './plan';
import type { AppState, NotifPrefs } from './types';

export const NOTIF_DEFAULT: NotifPrefs = {
  on: true, discreet: true, morning: '8:00 am', evening: '8:00 pm', quietStart: '10:00 pm', quietEnd: '7:00 am',
  k: { morning: true, evening: true, meds: true, meetings: true, milestones: true, storms: true, arrivals: true, quiet: true },
};

export const NKINDS: [keyof NotifPrefs['k'], string, string][] = [
  ['morning', 'Morning check-in', "A short good morning with today's plan."],
  ['evening', 'Evening nudge', "Only if something is left on today's plan."],
  ['meds', 'Medication', 'At each dose time in your plan.'],
  ['meetings', 'Meetings, sessions and service', 'One hour before.'],
  ['milestones', 'Milestones', 'The evening before a milestone.'],
  ['storms', 'Hard dates', 'Two weeks ahead to write a plan, and the morning of.'],
  ['arrivals', 'Postcards and messages', 'When something arrives from your people.'],
  ['quiet', 'Thinking of you', "If you haven't opened the app in three days. Never a guilt trip."],
];

export type Notif = { v: number; t: string; kind: string; body: string; go: string };

export const inQuiet = (v: number, N: NotifPrefs) => {
  const a = tmin(N.quietStart);
  const b = tmin(N.quietEnd);
  if (a === null || b === null || a === b) return false;
  return a < b ? v >= a && v < b : v >= a || v < b;
};

/**
 * Reminders for a day. Discreet text never mentions recovery or substances. No reminders at all on a day
 * the person reported a return to use. Quiet hours apply to everything except dose times the person set;
 * at most 4 others a day; a dose at the same minute as the morning check-in rides along with it.
 */
export function notifsFor(s: AppState, date: DateStr): Notif[] {
  const N = s.notif;
  if (!N.on) return [];
  const ds = diffDays(s.soberDate, date) + 1;
  if (s.days[date]?.lapse || ds <= 0) return [];
  const K = N.k;
  const name = s.profile.name.trim() || 'friend';
  const out: Notif[] = [];
  const add = (v: number | null, kind: string, discreet: string, full: string, go: string) => {
    if (v !== null) out.push({ v, t: tfmt(v), kind, body: N.discreet ? discreet : full, go });
  };
  if (K.morning) add(tmin(N.morning), 'morning', `Good morning, ${name}. Today's plan is ready.`, `Good morning, ${name}. Check in and see today's plan.`, 'today');
  if (K.meds) s.plan.meds.forEach((m) => m.times.forEach((tm) => add(tmin(tm), 'meds', `Reminder for ${tm}.`, `Time for ${m.n}.`, 'today')));
  if (K.meetings) due(s, date).filter((it) => it.kind !== 'Medication').forEach((it) => {
    const v = firstTime(it.sub);
    if (v !== null) add(v - 60 < 0 ? 0 : v - 60, 'meetings', `Coming up at ${tfmt(v)}.`, `${it.label} at ${tfmt(v)}.`, 'today');
  });
  if (K.milestones && (MEDALS.some((M) => M.m === ds + 1) || s.beat === ds + 1)) add(tmin(N.evening), 'milestones', 'Something good happens tomorrow.', `Tomorrow is day ${ds + 1}.`, 'today');
  if (K.storms) s.storms.forEach((x) => {
    const g = diffDays(date, x.date);
    if (g === 0) add(tmin(N.morning), 'storms', "Today's plan has a note for you.", `Today is ${x.n}. Your plan is ready.`, 'year');
    if (g === 14 && !x.p.trim()) add(tmin(N.morning), 'storms', "A date is coming up. Plan it while it's calm.", `${x.n} is in two weeks. Write your plan while it's calm.`, 'year');
  });
  if (K.evening && !s.kept[date]) add(tmin(N.evening), 'evening', "A few things are left on today's plan.", "Check in and finish today's plan to keep the day.", 'today');

  let n = 0;
  const kept = out
    .filter((x) => x.kind === 'meds' || !inQuiet(x.v, N))
    .sort((a, b) => a.v - b.v)
    .filter((x) => x.kind === 'meds' || ++n <= 4);
  // A dose at the same minute as a morning check-in that made it through rides along with it.
  const mo = kept.find((x) => x.kind === 'morning');
  if (mo) for (let j = kept.length - 1; j >= 0; j--) {
    const x = kept[j];
    if (x.kind === 'meds' && x.v === mo.v) { mo.body += N.discreet ? ` Your ${x.t} reminder too.` : ` ${x.body}`; kept.splice(j, 1); }
  }
  return kept;
}
