import { diffDays, pl, type DateStr } from './dates';
import { meetsOn } from './plan';
import type { AppState, ExpItem, Ride } from './types';

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const uid = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const clamp = (n: number | null) => (n === null || Number.isNaN(n) ? null : Math.max(0, Math.min(10, Math.round(n))));

/** Record one time through Not Alone, with how strong the obsessive thoughts were at the start and the end. */
export function logRide(s0: AppState, b: number | null, a: number | null, at: string = new Date().toISOString()): AppState {
  const s = clone(s0);
  s.rides = [...s.rides, { at, b: clamp(b), a: clamp(a) }].slice(-300);
  s.updatedAt = new Date().toISOString();
  return s;
}

export type RideEvidence = {
  /** Times rated at both the start and the end. */
  n: number;
  /** Average strength at the start and at the end, to one decimal. */
  before: number;
  after: number;
  /** Times it was weaker at the end than at the start. */
  eased: number;
};

/** The person's own evidence that obsessive thoughts pass: from their last `last` rated rides. */
export function rideEvidence(rides: Ride[], last = 10): RideEvidence | null {
  const rated = rides.filter((r): r is Ride & { b: number; a: number } => r.b !== null && r.a !== null).slice(-last);
  if (!rated.length) return null;
  const avg = (xs: number[]) => Math.round((xs.reduce((t, x) => t + x, 0) / xs.length) * 10) / 10;
  return { n: rated.length, before: avg(rated.map((r) => r.b)), after: avg(rated.map((r) => r.a)), eased: rated.filter((r) => r.a < r.b).length };
}

/** One sentence of that evidence, or null until there are at least two rated times. */
export function rideEvidenceLine(rides: Ride[], ridden: number): string | null {
  const e = rideEvidence(rides);
  if (!e || e.n < 2) return null;
  const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(1));
  const eased = e.eased === e.n ? `Every one of the last ${e.n} times` : `${e.eased} of the last ${e.n} times`;
  if (e.eased === 0) return `You've stayed with it ${pl(e.n, 'time')} and you're still here. You've gotten through it ${pl(Math.max(ridden, e.n), 'time')} in all, not alone.`;
  // Only quote the averages when they went down: "eased: on average from 5 to 6" would contradict itself.
  const avg = e.after < e.before ? `: on average from ${fmt(e.before)} to ${fmt(e.after)} out of 10` : '';
  return `${eased}, it eased${avg}. You've gotten through it ${pl(Math.max(ridden, e.n), 'time')} in all, not alone.`;
}

// What my experience shows me

export type ExpKind = 'cost' | 'gain';

export function addExp(s0: AppState, kind: ExpKind, x: string): AppState {
  const t = x.trim().slice(0, 280);
  if (!t) return s0;
  const s = clone(s0);
  s.exp[kind] = [...s.exp[kind], { id: uid(kind[0]), x: t }].slice(-50);
  s.updatedAt = new Date().toISOString();
  return s;
}

export function removeExp(s0: AppState, kind: ExpKind, id: string): AppState {
  const s = clone(s0);
  s.exp[kind] = s.exp[kind].filter((e: ExpItem) => e.id !== id);
  s.gone[id] = new Date().toISOString();
  s.updatedAt = new Date().toISOString();
  return s;
}

/** A few lines to show in a hard moment, turning through the list so it doesn't go stale. */
export function expPick(items: ExpItem[], k: number, n = 3): ExpItem[] {
  if (items.length <= n) return items;
  const start = ((k % items.length) + items.length) % items.length;
  return Array.from({ length: n }, (_, j) => items[(start + j) % items.length]);
}

/** What staying sober has given, as the app has seen it: the person's own record, never anyone else's. */
export function yearEvidence(s: AppState, today: DateStr, fromPeople = 0): string[] {
  const run = Math.max(0, diffDays(s.soberDate, today) + 1);
  let checkins = 0;
  // Check-ins made in the app (days before joining are filled in from the sober date, so they don't count here).
  Object.entries(s.days).forEach(([date, d]) => { if (d.in && !d.lapse && diffDays(s.startDate, date) >= 0) checkins++; });
  let meetings = 0;
  Object.keys(s.plog).forEach((d) => { meetings += meetsOn(s, d); });
  const calls = s.seven.filter((p) => p.last).length;
  const out = [
    run > 0 ? `${pl(run, 'day')} sober in this stretch` : '',
    checkins > 1 ? `${pl(checkins, 'honest check-in')}` : '',
    meetings > 0 ? `${pl(meetings, 'meeting')} on your plan` : '',
    s.ridden > 0 ? `Got through obsessive thoughts ${pl(s.ridden, 'time')}, and still here` : '',
    s.medals.length ? `${pl(s.medals.length, 'milestone')} reached` : '',
    fromPeople > 0 ? `${pl(fromPeople, 'message')} from your people` : '',
    calls > 0 ? `Real talks with ${calls === 1 ? '1 person' : `${calls} people`} in your Seven` : '',
  ];
  return out.filter(Boolean);
}
