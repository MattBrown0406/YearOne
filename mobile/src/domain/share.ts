import { addDays, diffDays, type DateStr } from './dates';
import { attendance, due, isDone, meetsOn } from './plan';
import { daysSoberOn } from './state';
import type { AppState } from './types';
import { activeSigns } from './weekly';

/**
 * What a sponsor or coach can be shown, one day at a time, and only the fields the person chose in their Contract
 * (the server filters again). Never notes, letters, the journal, names of the Seven, or anything the person wrote.
 */
export const COACH_FIELDS: [string, string][] = [
  ['days', 'Days sober'],
  ['checkins', 'Daily check-ins'],
  ['kept', 'Days kept'],
  ['meetings', 'Meetings'],
  ['plan', 'Plan done'],
  ['meds', 'Medication taken'],
  ['appts', 'Appointments kept'],
  ['people', 'Calls with their Seven'],
  ['signs', 'Warning signs showing'],
  ['returns', 'A return to use, if they report one'],
];
export const fieldLabel = (k: string) => COACH_FIELDS.find(([x]) => x === k)?.[1] ?? k;

export type ShareRow = {
  day: DateStr; days: number | null; checkins: boolean; kept: boolean; meetings: number; plan: string; meds: string; appts: string;
  people: number; signs: number | null; returns: boolean;
};

export function shareDay(s: AppState, date: DateStr, today: DateStr): ShareRow {
  const rec = s.days[date] || {};
  const log = s.plog[date] || {};
  const items = due(s, date);
  const meds = items.filter((it) => it.kind === 'Medication');
  const ap = attendance(s, date, date);
  return {
    day: date,
    // Days sober as of today only (past days are counted from today's sober date, which a return to use moves).
    days: date === today ? Math.max(0, daysSoberOn(s, today)) : null,
    checkins: !!rec.in && !rec.lapse,
    kept: !!s.kept[date],
    meetings: meetsOn(s, date),
    plan: items.length ? `${items.filter((it) => isDone(log[it.key])).length}/${items.length}` : '',
    meds: meds.length ? `${meds.filter((it) => isDone(log[it.key])).length}/${meds.length}` : '',
    appts: ap.due ? `${ap.went}/${ap.due}` : '',
    people: s.seven.filter((p) => p.last === date).length,
    // Warning signs are worked out on the phone; only how many are showing today is shared, never which.
    signs: date === today ? activeSigns(s, today).length : null,
    returns: !!rec.lapse,
  };
}

/** The last `n` days (from when the person started using Year One), newest last. */
export function shareDays(s: AppState, today: DateStr, n = 30): ShareRow[] {
  const out: ShareRow[] = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = addDays(today, -i);
    if (diffDays(s.startDate, d) < 0) continue;
    out.push(shareDay(s, d, today));
  }
  return out;
}
