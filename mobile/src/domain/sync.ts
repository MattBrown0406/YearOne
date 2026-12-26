import { addDays, diffDays } from './dates';
import { backfill } from './state';
import type { AppState, ContractKey } from './types';

const CONTRACT_KEYS: ContractKey[] = ['call', 'stepUp', 'witness', 'warn', 'sum'];
/** Removal markers are kept about six months: long enough for any phone that's been away to come back. */
const GONE_DAYS = 180;
/** Change times for single answers and ticks are kept 90 days: answers are only asked about for two days. */
const PLOG_STAMP_DAYS = 90;

/** Parts the person edits as a whole. Each one merges from the copy that changed it last (see `sat`). */
const SECTIONS: Record<string, { get: (s: AppState) => unknown; set: (s: AppState, v: any) => void }> = {
  plan: { get: (s) => s.plan, set: (s, v) => { s.plan = v; } },
  profile: { get: (s) => s.profile, set: (s, v) => { s.profile = v; } },
  notif: { get: (s) => s.notif, set: (s, v) => { s.notif = v; } },
  meetPref: { get: (s) => s.meetPref, set: (s, v) => { s.meetPref = v; } },
  warnSigns: { get: (s) => s.warn.signs, set: (s, v) => { s.warn = { ...s.warn, signs: v }; } },
  warnSnooze: { get: (s) => s.warn.snooze, set: (s, v) => { s.warn = { ...s.warn, snooze: v }; } },
  skip: { get: (s) => s.skip, set: (s, v) => { s.skip = v; } },
  sober: { get: (s) => s.soberDate, set: () => {} },
};

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/**
 * Record when each part of the state changed, by comparing the state before and after a change the person made.
 * The app calls this for every change it saves (not for merges, which carry the times over).
 */
export function stampSections(prev: AppState, next: AppState, now: string = new Date().toISOString()): AppState {
  const sat: Record<string, string> = { ...(next.sat || {}) };
  let changed = false;
  const stamp = (k: string) => { sat[k] = now; changed = true; };
  Object.entries(SECTIONS).forEach(([k, sec]) => { if (!same(sec.get(prev), sec.get(next))) stamp(k); });
  new Set([...Object.keys(prev.plog), ...Object.keys(next.plog)]).forEach((d) => {
    const x = prev.plog[d] || {};
    const y = next.plog[d] || {};
    if (x === y) return;
    new Set([...Object.keys(x), ...Object.keys(y)]).forEach((k) => { if (x[k] !== y[k]) stamp(`plog:${d}:${k}`); });
  });
  const cutoff = Date.parse(now) - PLOG_STAMP_DAYS * 864e5;
  Object.keys(sat).forEach((k) => { if (k.startsWith('plog:') && Date.parse(sat[k]) < cutoff) { delete sat[k]; changed = true; } });
  return changed ? { ...next, sat } : next;
}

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

  const days: AppState['days'] = {};
  new Set([...Object.keys(a.days), ...Object.keys(b.days)]).forEach((d) => {
    const x = a.days[d] || {};
    const y = b.days[d] || {};
    const lapse = !!(x.lapse || y.lapse);
    days[d] = lapse ? { lapse: true, in: false } : { in: !!(x.in || y.in) };
  });

  // The sober date comes from the copy that changed it last, so a correction in Settings stands. A return to use
  // always stands: the date is never before the day after the last day reported as a return to use. Copies saved
  // before change times existed: the later date wins, as before.
  const ta = (a.sat || {}).sober || '';
  const tb = (b.sat || {}).sober || '';
  let soberDate = ta === tb ? (diffDays(a.soberDate, b.soberDate) > 0 ? b.soberDate : a.soberDate) : ta > tb ? a.soberDate : b.soberDate;
  const lastLapse = Object.keys(days).filter((d) => days[d].lapse).sort().pop();
  if (lastLapse && diffDays(lastLapse, soberDate) <= 0) soberDate = addDays(lastLapse, 1);
  // The level comes from the copy on that sober date whose run is further along. Taking it from the newer copy alone
  // could undo a level earned on the other phone when the newer one only changed a setting.
  const onDate = [a, b].filter((x) => x.soberDate === soberDate);
  const later = onDate.length === 2 ? (a.run !== b.run ? (a.run > b.run ? a : b) : newer)
    : onDate.length === 1 ? onDate[0] : diffDays(a.soberDate, b.soberDate) > 0 ? b : a;
  const kept: AppState['kept'] = {};
  Object.keys(union(a.kept, b.kept)).forEach((d) => { if (!days[d]?.lapse) kept[d] = true; });

  // Each answer or tick comes from the copy that changed it last, so a corrected answer ("I didn't go") or an
  // untick stands. Copies saved before change times existed: ticks are unioned; an appointment answer comes from the
  // newer copy (its codes aren't ordered: taking the larger one turned "didn't go" into "went").
  const sa = a.sat || {};
  const sb = b.sat || {};
  const appts = new Set([...a.plan.ther, ...b.plan.ther].map((x) => x.id));
  const plog: AppState['plog'] = {};
  new Set([...Object.keys(a.plog), ...Object.keys(b.plog)]).forEach((d) => {
    const x = a.plog[d] || {};
    const y = b.plog[d] || {};
    const o: Record<string, number> = {};
    new Set([...Object.keys(x), ...Object.keys(y)]).forEach((k) => {
      const pa = sa[`plog:${d}:${k}`] || '';
      const pb = sb[`plog:${d}:${k}`] || '';
      let v: number | undefined;
      if (pa || pb) v = pa === pb ? newer.plog[d]?.[k] : pa > pb ? x[k] : y[k];
      else if (appts.has(k)) v = newer.plog[d]?.[k] ?? older.plog[d]?.[k];
      else v = Math.max(x[k] || 0, y[k] || 0);
      if (v !== undefined) o[k] = v;
    });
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

  // Things removed on either phone stay removed.
  const gone: AppState['gone'] = {};
  const cutoff = Date.now() - GONE_DAYS * 864e5;
  Object.entries({ ...older.gone, ...newer.gone }).forEach(([id, t]) => { if (Date.parse(t) >= cutoff) gone[id] = t; });
  const live = <T extends { id: string }>(xs: T[]) => xs.filter((x) => !gone[x.id]);

  // Each Contract term, with its waiting change, comes from the copy that changed that term last.
  const contract = { ...newer.contract };
  const pend: AppState['pend'] = {};
  const cat: AppState['cat'] = {};
  CONTRACT_KEYS.forEach((k) => {
    const ta = a.cat[k] || '';
    const tb = b.cat[k] || '';
    const src = ta === tb ? newer : ta > tb ? a : b;
    contract[k] = src.contract[k] ?? '';
    if (src.pend[k]) pend[k] = src.pend[k];
    if (ta || tb) cat[k] = ta > tb ? ta : tb;
  });
  contract.signed = [a.contract.signed, b.contract.signed].filter(Boolean).sort()[0] || null;

  const rideCount = new Set([...a.rides, ...b.rides].map((r) => r.at)).size;
  const seven = live(byId(newer.seven, older.seven)).map((p) => {
    const q = older.seven.find((x) => x.id === p.id);
    const last = [p.last, q?.last].filter(Boolean).sort().pop() || null;
    return { ...p, last };
  });

  const out: AppState = {
    ...newer,
    startDate: diffDays(a.startDate, b.startDate) > 0 ? a.startDate : b.startDate,
    soberDate,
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
    storms: live(byId(newer.storms, older.storms)),
    selfLetters: live(byId(newer.selfLetters, older.selfLetters)),
    rungs: live(byId(newer.rungs, older.rungs)),
    sent: byId(newer.sent, older.sent),
    journal: [...journal.values()].sort((x, y) => diffDays(y.date, x.date)),
    draws: [...draws.values()].sort((x, y) => diffDays(x.date, y.date)).slice(0, 60),
    opened,
    cards: Math.max(a.cards, b.cards),
    ridden: Math.max(a.ridden, b.ridden, rideCount),
    rides: [...new Map([...older.rides, ...newer.rides].map((x) => [x.at, x])).values()].sort((x, y) => x.at.localeCompare(y.at)).slice(-300),
    exp: { cost: live(byId(newer.exp.cost, older.exp.cost)), gain: live(byId(newer.exp.gain, older.exp.gain)) },
    contract,
    pend,
    cat,
    gone,
    warn: { ...newer.warn, self: { ...older.warn.self, ...newer.warn.self } },
    reviews: [...new Map([...older.reviews, ...newer.reviews].map((r) => [r.w, r])).values()].sort((x, y) => x.w.localeCompare(y.w)),
    rc: [...new Map([...(older.rc || []), ...(newer.rc || [])].map((r) => [r.at, r])).values()].sort((x, y) => x.at.localeCompare(y.at)),
    skip: newer.skip || {},
    sat: Object.fromEntries([...new Set([...Object.keys(sa), ...Object.keys(sb)])].map((k) => [k, (sa[k] || '') > (sb[k] || '') ? sa[k] : sb[k]])),
    life: [...new Map([...(older.life || []), ...(newer.life || [])].map((r) => [r.at, r])).values()].sort((x, y) => x.at.localeCompare(y.at)),
    updatedAt: new Date().toISOString(),
  };
  Object.entries(SECTIONS).forEach(([k, sec]) => {
    const x = sa[k] || '';
    const y = sb[k] || '';
    if (x !== y) sec.set(out, sec.get(x > y ? a : b));
  });
  // A sober date corrected to a different day before the app was started: lay the days before the start again from
  // it, so days the person said weren't sober don't come back from the other copy.
  // (Not after a return to use: that date is after the start, and the days before the start stay laid.)
  if (ta !== tb && diffDays(soberDate, out.startDate) >= 0) backfill(out);
  return out;
}
