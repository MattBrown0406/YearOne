import { diffDays } from './dates';
import type { AppState } from './types';

const byId = <T extends { id: string }>(newer: T[], older: T[]) => {
  const m = new Map<string, T>();
  older.forEach((x) => m.set(x.id, x));
  newer.forEach((x) => m.set(x.id, x));
  return [...m.values()];
};

const union = <T,>(a: Record<string, T>, b: Record<string, T>) => ({ ...b, ...a });

/**
 * Combine two copies of the same person's state (two phones, or this phone and the server) without losing
 * anything earned. Facts are unioned: check-ins, kept days, plan ticks, medals, opened letters, notes sent,
 * journal entries. A return to use on either copy stands: the later sober date wins, and a day reported as a
 * return to use stays that way. Settings and lists the person edits (plan, profile, Contract, reminders) come
 * from the copy changed most recently.
 */
export function mergeStates(a: AppState, b: AppState): AppState {
  const [newer, older] = a.updatedAt >= b.updatedAt ? [a, b] : [b, a];
  const later = diffDays(a.soberDate, b.soberDate) > 0 ? b : diffDays(b.soberDate, a.soberDate) > 0 ? a : newer;

  const days: AppState['days'] = {};
  new Set([...Object.keys(a.days), ...Object.keys(b.days)]).forEach((d) => {
    const x = a.days[d] || {};
    const y = b.days[d] || {};
    const lapse = !!(x.lapse || y.lapse);
    days[d] = lapse ? { lapse: true, in: false } : { in: !!(x.in || y.in) };
  });
  const kept: AppState['kept'] = {};
  Object.keys(union(a.kept, b.kept)).forEach((d) => { if (!days[d]?.lapse) kept[d] = true; });

  const plog: AppState['plog'] = {};
  new Set([...Object.keys(a.plog), ...Object.keys(b.plog)]).forEach((d) => {
    const x = a.plog[d] || {};
    const y = b.plog[d] || {};
    const o: Record<string, number> = {};
    new Set([...Object.keys(x), ...Object.keys(y)]).forEach((k) => { o[k] = Math.max(x[k] || 0, y[k] || 0); });
    plog[d] = o;
  });

  const medals = new Map<string, { m: number; date: string }>();
  [...older.medals, ...newer.medals].forEach((x) => medals.set(`${x.m}@${x.date}`, x));
  const runs = new Map<string, { start: string; len: number }>();
  [...older.runs, ...newer.runs].forEach((x) => { const r = runs.get(x.start); runs.set(x.start, r && r.len > x.len ? r : x); });
  const journal = new Map<string, AppState['journal'][number]>();
  [...older.journal, ...newer.journal].forEach((x) => journal.set(`${x.date}|${x.x}`, x));
  const draws = new Map<string, AppState['draws'][number]>();
  [...older.draws, ...newer.draws].forEach((x) => draws.set(`${x.id}|${x.date}`, x));
  const opened: AppState['opened'] = { ...older.opened };
  Object.entries(newer.opened).forEach(([k, v]) => { opened[k] = opened[k] ? Math.min(opened[k], v) : v; });

  const seven = byId(newer.seven, older.seven).map((p) => {
    const q = older.seven.find((x) => x.id === p.id);
    const last = [p.last, q?.last].filter(Boolean).sort().pop() || null;
    return { ...p, last };
  });

  return {
    ...newer,
    startDate: diffDays(a.startDate, b.startDate) > 0 ? a.startDate : b.startDate,
    soberDate: later.soberDate,
    level: later.level,
    prior: later.prior,
    run: later.run,
    beat: later.beat,
    days,
    kept,
    plog,
    cel: union(a.cel, b.cel),
    msSeen: union(a.msSeen, b.msSeen),
    heard: union(a.heard, b.heard),
    earned: union(a.earned, b.earned),
    medals: [...medals.values()],
    runs: [...runs.values()].sort((x, y) => diffDays(y.start, x.start)),
    wkScores: union(newer.wkScores, older.wkScores),
    keptWeeks: Math.max(a.keptWeeks, b.keptWeeks),
    wkEval: [a.wkEval, b.wkEval].filter(Boolean).sort().pop() || null,
    seven,
    storms: byId(newer.storms, older.storms),
    selfLetters: byId(newer.selfLetters, older.selfLetters),
    rungs: byId(newer.rungs, older.rungs),
    sent: byId(newer.sent, older.sent),
    journal: [...journal.values()].sort((x, y) => diffDays(y.date, x.date)),
    draws: [...draws.values()].sort((x, y) => diffDays(x.date, y.date)).slice(0, 60),
    opened,
    cards: Math.max(a.cards, b.cards),
    ridden: Math.max(a.ridden, b.ridden),
    rides: [...new Map([...older.rides, ...newer.rides].map((x) => [x.at, x])).values()].sort((x, y) => x.at.localeCompare(y.at)).slice(-300),
    exp: { cost: byId(newer.exp.cost, older.exp.cost), gain: byId(newer.exp.gain, older.exp.gain) },
    warn: { ...newer.warn, self: { ...older.warn.self, ...newer.warn.self } },
    reviews: [...new Map([...older.reviews, ...newer.reviews].map((r) => [r.w, r])).values()].sort((x, y) => x.w.localeCompare(y.w)),
    updatedAt: new Date().toISOString(),
  };
}
