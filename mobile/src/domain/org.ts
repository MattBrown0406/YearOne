import { addDays, diffDays, type DateStr } from './dates';
import { due, meetsOn } from './plan';
import type { AppState } from './types';

/**
 * What a treatment center's reports are built from: one small summary per day since discharge, worked out here on
 * the phone. Only counts and yes/no answers. Never names, notes, letters, the journal, "What my experience shows
 * me", the Seven's names, Pass it on notes or location. Days are numbered from discharge, not by calendar date.
 */
export type MemberDay = {
  d: number;
  checked_in: boolean;
  lapse: boolean;
  kept: boolean;
  meetings: number;
  plan_due: number;
  plan_done: number;
  doses_due: number;
  doses_taken: number;
  rides: number;
  ride_before: number | null;
  ride_after: number | null;
  seven: number;
};

const localDay = (iso: string): DateStr => {
  const t = new Date(iso);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
};
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);

export function memberDay(s: AppState, date: DateStr, discharged: DateStr): MemberDay {
  const rec = s.days[date] || {};
  const log = s.plog[date] || {};
  const items = due(s, date);
  const meds = items.filter((it) => it.kind === 'Medication');
  const rides = s.rides.filter((r) => localDay(r.at) === date);
  const rated = rides.filter((r) => r.b !== null && r.a !== null);
  return {
    d: diffDays(discharged, date),
    checked_in: !!rec.in && !rec.lapse,
    lapse: !!rec.lapse,
    kept: !!s.kept[date],
    meetings: meetsOn(s, date),
    plan_due: items.length,
    plan_done: items.filter((it) => !!log[it.key]).length,
    doses_due: meds.length,
    doses_taken: meds.filter((it) => !!log[it.key]).length,
    rides: rides.length,
    ride_before: avg(rated.map((r) => r.b as number)),
    ride_after: avg(rated.map((r) => r.a as number)),
    seven: s.seven.length,
  };
}

/**
 * The days to send: from discharge (or the day the person started using Year One, if later, because before that
 * the app knows nothing about their days) up to today. `since` limits it to recent days for routine updates.
 */
export function memberDays(s: AppState, discharged: DateStr, today: DateStr, since?: DateStr): MemberDay[] {
  let from = diffDays(discharged, s.startDate) > 0 ? s.startDate : discharged;
  if (since && diffDays(from, since) > 0) from = since;
  const out: MemberDay[] = [];
  for (let d = from; diffDays(d, today) >= 0 && out.length < 731; d = addDays(d, 1)) {
    const row = memberDay(s, d, discharged);
    if (row.d >= 0 && row.d <= 730) out.push(row);
  }
  return out;
}
