import { addDays, diffDays, fmtShort, isValidDate, parse, type DateStr } from './dates';
import { bump, knock } from './level';
import { LETTER_DAYS, MEDALS, FWD } from './milestones';
import { dayKept, DONE, due, EXCUSED, MISSED, weekStart, weekStats } from './plan';
import { drawPostcard, type CommunityCard, type PeopleCard } from './postcards';
import { NOTIF_DEFAULT } from './reminders';
import type { AppState, ContractKey, Drawn, LifeCheck, Profile, SelfLetter } from './types';

export type Pools = { people: PeopleCard[]; community: CommunityCard[] };
/** A sealed letter from one of the person's people (a `milestone` postcard on the server). */
export type PeopleLetter = { id: string; d: number; f: string; x: string; audioPath: string | null; duration: number | null };
export type Letter = { id: string; d: number; f: string; x: string; audioPath?: string | null; duration?: number | null; self: boolean };

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x));
const uid = (p: string) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export const PROFILE_DEFAULT: Profile = { name: '', region: '', path: 'other', meds: false, matters: [], kid: '', pet: '', why: '', tone: 'warm', people: true, naloxone: '' };

/**
 * Days the person was already sober before they started using the app count as laid bricks (no postcards:
 * those come with kept days in the app). Only days before the start date are touched, up to a year back.
 */
export function backfill(s: AppState): void {
  Object.keys(s.days).forEach((d) => { if (diffDays(d, s.startDate) > 0 && !s.days[d].lapse) delete s.days[d]; });
  const from = diffDays(s.soberDate, s.startDate) > 365 ? addDays(s.startDate, -365) : s.soberDate;
  for (let d = from; diffDays(d, s.startDate) > 0; d = addDays(d, 1)) s.days[d] = { in: true };
}

export function createInitialState(opts: { profile: Profile; soberDate: DateStr; today: DateStr }): AppState {
  const s = baseState(opts);
  backfill(s);
  return s;
}

function baseState(opts: { profile: Profile; soberDate: DateStr; today: DateStr }): AppState {
  const soberDate = diffDays(opts.soberDate, opts.today) >= 0 ? opts.soberDate : opts.today;
  return {
    v: 1,
    startDate: opts.today,
    soberDate,
    profile: { ...PROFILE_DEFAULT, ...opts.profile },
    days: {},
    kept: {},
    level: 1,
    prior: 0,
    run: 0,
    cel: {},
    medals: [],
    beat: 0,
    runs: [],
    plan: { meet: { target: 3, home: '', hday: 2, htime: '7:00 pm' }, inTarget: 3, ther: [], meds: [], svc: [] },
    plog: {},
    wkScores: {},
    keptWeeks: 0,
    wkEval: null,
    contract: { call: '', stepUp: '', witness: '', warn: '', sum: '', signed: null },
    pend: {},
    seven: [],
    storms: [],
    selfLetters: [],
    opened: {},
    journal: [],
    draws: [],
    heard: {},
    cards: 0,
    msSeen: {},
    ridden: 0,
    rides: [],
    exp: { cost: [], gain: [] },
    meetPref: '',
    warn: { signs: [], self: {}, snooze: null, told: null },
    reviews: [],
    rc: [],
    life: [],
    skip: {},
    cat: {},
    gone: {},
    sat: {},
    rideDraws: { date: null, n: 0 },
    callDraw: null,
    svcDraw: null,
    sent: [],
    rungs: [],
    earned: {},
    notifyTesting: false,
    notif: clone(NOTIF_DEFAULT),
    updatedAt: new Date().toISOString(),
  };
}

/** Fill in anything missing from older saved state, so an update never loses data. */
export function migrate(raw: unknown, today: DateStr): AppState | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Partial<AppState>;
  if (!r.soberDate || !isValidDate(r.soberDate) || !r.profile) return null;
  const base = baseState({ profile: r.profile as Profile, soberDate: r.soberDate, today: r.startDate && isValidDate(r.startDate) ? r.startDate : today });
  const out = { ...base, ...r, soberDate: r.soberDate, startDate: base.startDate } as AppState;
  if (out.wkEval && !isValidDate(out.wkEval)) out.wkEval = null;
  if (!out.updatedAt || typeof out.updatedAt !== 'string') out.updatedAt = new Date(0).toISOString();
  out.profile = { ...PROFILE_DEFAULT, ...r.profile };
  out.plan = { ...base.plan, ...(r.plan || {}), meet: { ...base.plan.meet, ...(r.plan?.meet || {}) } };
  out.contract = { ...base.contract, ...(r.contract || {}) };
  out.notif = { ...base.notif, ...(r.notif || {}), k: { ...base.notif.k, ...(r.notif?.k || {}) } };
  out.rideDraws = r.rideDraws || base.rideDraws;
  out.rides = Array.isArray(r.rides) ? r.rides : [];
  out.exp = { cost: Array.isArray(r.exp?.cost) ? r.exp.cost : [], gain: Array.isArray(r.exp?.gain) ? r.exp.gain : [] };
  out.meetPref = typeof r.meetPref === 'string' ? r.meetPref : '';
  out.warn = { ...base.warn, ...(r.warn || {}), self: { ...(r.warn?.self || {}) } };
  out.reviews = Array.isArray(r.reviews) ? r.reviews : [];
  out.rc = Array.isArray(r.rc) ? r.rc.filter((x) => x && isValidDate(x.at) && Array.isArray(x.a) && x.a.length === 10) : [];
  out.skip = r.skip && typeof r.skip === 'object' ? r.skip : {};
  out.life = Array.isArray(r.life) ? r.life.filter((x) => x && isValidDate(x.at)) : [];
  out.cat = r.cat && typeof r.cat === 'object' ? r.cat : {};
  out.gone = r.gone && typeof r.gone === 'object' ? r.gone : {};
  out.sat = r.sat && typeof r.sat === 'object' ? r.sat : {};
  return out;
}

const touch = (s: AppState) => { s.updatedAt = new Date().toISOString(); };

/** Days in the current continuous run, counting today. 0 on the day of a return to use. */
export const daysSoberOn = (s: AppState, today: DateStr) => Math.max(0, diffDays(s.soberDate, today) + 1);

const laid = (d?: { in?: boolean; lapse?: boolean }) => !!d && !d.lapse && !!d.in;

/** Bricks in the current wall. */
/** A day in the current run counts as laid when checked in, or when it came before the person joined (their
 * sober date says they were sober). A reported return to use is never counted. */
export const laidInRun = (s: AppState, d: DateStr) => {
  const r = s.days[d];
  if (r?.lapse) return false;
  return !!r?.in || (diffDays(d, s.startDate) > 0 && diffDays(s.soberDate, d) >= 0);
};

/** Bricks in the current wall. */
export function runBricks(s: AppState, today: DateStr) {
  const pre = Math.max(0, Math.min(diffDays(s.soberDate, s.startDate), diffDays(s.soberDate, today) + 1));
  let n = pre;
  const from = pre ? s.startDate : s.soberDate;
  for (let d = from; diffDays(d, today) >= 0; d = addDays(d, 1)) if (laid(s.days[d])) n++;
  return n;
}

/** Bricks laid before the current run: the foundation the wall stands on. */
export function foundation(s: AppState) {
  return Object.entries(s.days).filter(([d, r]) => diffDays(d, s.soberDate) > 0 && laid(r)).length;
}

export const totalBricks = (s: AppState) => Object.values(s.days).filter(laid).length;

/** The per-day plan log for a date (created on write). */
const logFor = (s: AppState, date: DateStr) => (s.plog[date] = s.plog[date] || {});

export type Effect = { card?: Drawn; why?: string; toast?: string };

/** Mark the day kept once it qualifies: level up and draw a postcard. */
function keepDay(s: AppState, date: DateStr, pools: Pools, rnd: () => number): { state: AppState; card: Drawn | null } {
  if (s.kept[date] || !dayKept(s, date)) return { state: s, card: null };
  s.kept[date] = true;
  // A day answered late (an evening appointment answered the next morning) counts toward the level only if it is part
  // of the current run.
  if (diffDays(s.soberDate, date) >= 0) bump(s);
  const r = drawPostcard(s, 'day', date, pools, rnd);
  return { state: r.state, card: r.card };
}

const KEPT_WHY = "Day kept: checked in and every item on today's plan done.";

/** "Sober today": lay today's brick, and keep the day if the plan is done too. */
export function checkIn(s0: AppState, today: DateStr, pools: Pools, rnd: () => number = Math.random): { state: AppState; effect: Effect } {
  const s = clone(s0);
  const d = (s.days[today] = s.days[today] || {});
  if (d.lapse || daysSoberOn(s, today) <= 0) return { state: s0, effect: { toast: 'Your new date starts tomorrow.' } };
  d.in = true;
  const k = keepDay(s, today, pools, rnd);
  touch(k.state);
  return { state: k.state, effect: k.card ? { card: k.card, why: KEPT_WHY } : { toast: `Brick laid. ${runBricks(k.state, today)} in this wall.` } };
}

/** Tick or untick a plan item for today. */
export function togglePlanItem(s0: AppState, today: DateStr, key: string, pools: Pools, rnd: () => number = Math.random): { state: AppState; effect: Effect } {
  let s = clone(s0);
  const l = logFor(s, today);
  const on = !l[key];
  if (on) l[key] = 1;
  else delete l[key];
  const it = due(s, today).find((x) => x.key === key);
  let effect: Effect = {};
  if (on && it && it.kind === 'Service' && s.svcDraw !== today && !s.days[today]?.lapse) {
    s.svcDraw = today;
    const r = drawPostcard(s, 'svc', today, pools, rnd, 's');
    s = r.state;
    effect = { card: r.card, why: `You showed up: ${it.label}.` };
    const k = keepDay(s, today, pools, rnd);
    s = k.state;
  } else if (on) {
    const k = keepDay(s, today, pools, rnd);
    s = k.state;
    if (k.card) effect = { card: k.card, why: KEPT_WHY };
    else if (it) effect = { toast: it.kind === 'Medication' ? 'Dose logged.' : it.kind === 'Meeting' ? `Meeting logged. ${weekStats(s, weekStart(s, today), today).meet[0]} this week.` : 'Logged. Nice work.' };
  }
  touch(s);
  return { state: s, effect };
}

/**
 * "Did you go?" for an appointment on `date`: went, moved or cancelled (handled, but not attendance), or didn't go.
 * `null` clears the answer. Answering for today can keep the day, like ticking any other plan item.
 */
export function answerAppointment(s0: AppState, date: DateStr, id: string, ans: 'went' | 'moved' | 'missed' | null, today: DateStr, pools: Pools, rnd: () => number = Math.random): { state: AppState; effect: Effect } {
  let s = clone(s0);
  const l = logFor(s, date);
  if (ans === null) delete l[id];
  else l[id] = ans === 'went' ? DONE : ans === 'moved' ? EXCUSED : MISSED;
  let effect: Effect = { toast: ans === 'went' ? 'Logged. Showing up is the work.' : ans === 'moved' ? 'Noted as moved or cancelled. It won\'t count against you.' : ans === 'missed' ? "Noted. Thanks for being honest. Can you book the next one today?" : 'Answer cleared.' };
  // Today, or a day still waiting for its answer ("Did you make it?" asks about the last two days).
  const late = diffDays(date, today);
  if (late >= 0 && late <= 2 && ans && ans !== 'missed') {
    const k = keepDay(s, date, pools, rnd);
    s = k.state;
    if (k.card) effect = { card: k.card, why: KEPT_WHY };
  }
  touch(s);
  return { state: s, effect };
}

/** Save the monthly life outcomes answers (one per day: a second the same day replaces it). */
export function saveLife(s0: AppState, x: Omit<LifeCheck, 'at'>, today: DateStr): AppState {
  const s = clone(s0);
  s.life = s.life.filter((c) => c.at !== today).concat({ at: today, ...x });
  touch(s);
  return s;
}

/** Save a recovery capital check (ten answers, 1 to 6). One per day: a second one the same day replaces it. */
export function saveCapital(s0: AppState, a: number[], today: DateStr): AppState {
  const s = clone(s0);
  s.rc = s.rc.filter((x) => x.at !== today).concat({ at: today, a: a.map((v) => Math.max(1, Math.min(6, Math.round(v)))) });
  touch(s);
  return s;
}

/** A meeting that isn't the home group. */
export function logExtraMeeting(s0: AppState, today: DateStr): AppState {
  const s = clone(s0);
  const l = logFor(s, today);
  l.xm = (l.xm || 0) + 1;
  touch(s);
  return s;
}

export function undoExtraMeeting(s0: AppState, today: DateStr): AppState {
  const s = clone(s0);
  const l = logFor(s, today);
  if (l.xm) l.xm -= 1;
  if (!l.xm) delete l.xm;
  touch(s);
  return s;
}

/**
 * A return to use, reported honestly. Today is marked, the level goes to 1 (the earlier level returns after
 * 3 kept days), and the new date is tomorrow. Everything earned stays: bricks, letters opened, notes sent and
 * medals. The next wall marks the day one past the stretch that just ended.
 */
export function returnToUse(s0: AppState, today: DateStr): AppState {
  const s = clone(s0);
  if (s.days[today]?.lapse) return s0;
  const d = (s.days[today] = s.days[today] || {});
  d.lapse = true;
  d.in = false;
  delete s.kept[today];
  knock(s);
  const len = Math.max(0, diffDays(s.soberDate, today));
  s.runs = s.runs.concat({ start: s.soberDate, len });
  s.beat = len > 0 && len + 1 < 365 ? len + 1 : 0;
  s.soberDate = addDays(today, 1);
  touch(s);
  return s;
}

export type Celebration = number | 'beat';

/**
 * Award any milestone reached in the current run. Celebrations for milestones crossed in the last week are
 * returned in day order, so two crossed together play one after another.
 */
export function awardMilestones(s0: AppState, today: DateStr): { state: AppState; queue: Celebration[] } {
  const ds = daysSoberOn(s0, today);
  const s = clone(s0);
  const q: [number, Celebration][] = [];
  let top: number | null = null;
  MEDALS.forEach((M) => {
    const k = `${M.m}@${s.soberDate}`;
    if (ds >= M.m && !s.cel[k]) {
      s.cel[k] = true;
      s.medals.push({ m: M.m, date: addDays(s.soberDate, M.m - 1) });
      top = M.m;
    }
  });
  if (top !== null && ds - top <= 7) q.push([top, top]);
  const bk = `beat@${s.soberDate}`;
  if (s.beat && ds >= s.beat && !s.cel[bk]) {
    s.cel[bk] = true;
    if (!MEDALS.some((M) => M.m === s.beat) && ds - s.beat <= 7) q.push([s.beat, 'beat']);
  }
  const changed = JSON.stringify(s.cel) !== JSON.stringify(s0.cel);
  if (!changed) return { state: s0, queue: [] };
  touch(s);
  return { state: s, queue: q.sort((a, b) => a[0] - b[0]).map((x) => x[1]) };
}

export const medalEarned = (s: AppState, m: number) => !!s.cel[`${m}@${s.soberDate}`];
export const medalEarnedBefore = (s: AppState, m: number) => !medalEarned(s, m) && s.medals.some((x) => x.m === m);

/**
 * Daily housekeeping: apply Contract changes whose 72 hours are up, score finished plan weeks
 * (a kept week, 80% or more, brings a postcard) and sync ladder rungs.
 */
/** When a pending Contract change takes effect, in ms. Older saves stored a date: the start of that day. */
export const pendingAt = (at: string) => (at.length === 10 ? parse(at).getTime() : Date.parse(at));

export function catchUp(s0: AppState, today: DateStr, pools: Pools, rnd: () => number = Math.random, now: number = Date.now()): { state: AppState; effects: Effect[] } {
  let s = clone(s0);
  const effects: Effect[] = [];
  (Object.keys(s.pend) as ContractKey[]).forEach((k) => {
    const p = s.pend[k];
    if (p && pendingAt(p.at) <= now) {
      s.contract[k] = p.v;
      delete s.pend[k];
      // cat keeps the time the change was asked for. Taking effect isn't a new decision: a "Keep it as it was" made on
      // another phone during the 72 hours is newer and must win a merge.
      effects.push({ toast: `A Contract change took effect: ${p.label}` });
    }
  });
  const cur = weekStart(s, today);
  let w = s.wkEval ? addDays(s.wkEval, 7) : s.startDate;
  while (diffDays(w, cur) > 0) {
    const sc = weekStats(s, w, today).score;
    s.wkScores[w] = sc;
    s.wkEval = w;
    if (sc >= 80) {
      s.keptWeeks++;
      // No postcard on the day of a return to use; the kept week still counts.
      if (!s.days[today]?.lapse) {
        const r = drawPostcard(s, 'plan', today, pools, rnd);
        s = r.state;
        effects.push({ card: r.card, why: `Plan kept the week of ${fmtShort(w)} (${sc}%).` });
      } else effects.push({ toast: `Plan kept the week of ${fmtShort(w)} (${sc}%).` });
    }
    w = addDays(w, 7);
  }
  const ds = daysSoberOn(s, today);
  s.rungs.forEach((r) => { if (ds >= r.d) s.earned[r.id] = true; });
  if (JSON.stringify(s) === JSON.stringify(s0)) return { state: s0, effects };
  touch(s);
  return { state: s, effects };
}

/** A rung is on when reached in this run, or earned before and the new run is two weeks old. */
export function rungState(s: AppState, id: string, d: number, today: DateStr): 'on' | 'paused' | 'ahead' {
  const ds = daysSoberOn(s, today);
  if (ds >= d || (s.earned[id] && ds >= 14)) return 'on';
  return s.earned[id] ? 'paused' : 'ahead';
}

/**
 * Change a Contract term. Setting a term for the first time takes effect now. Changing or removing an
 * existing commitment waits 72 hours, so it is decided on a clear day, and the witness can be told.
 */
/** A weekly summary change that only adds: the same person, and every field shared before is still shared. */
export function sumStricter(cur: string, next: string) {
  const [a, af = ''] = cur.split('|');
  const [b, bf = ''] = next.split('|');
  if (!a || a !== b) return false;
  const have = new Set(bf.split(',').filter(Boolean));
  return af.split(',').filter(Boolean).every((f) => have.has(f));
}

export function changeContract(s0: AppState, k: ContractKey, v: string, label: string, today: DateStr, now: number = Date.now()): { state: AppState; now: boolean; message: string } {
  const s = clone(s0);
  s.cat[k] = new Date(now).toISOString();
  const cur = s.contract[k];
  v = v.trim();
  if (v === cur) {
    const had = !!s.pend[k];
    delete s.pend[k];
    touch(s);
    return { state: s, now: true, message: had ? 'Kept as it was.' : 'No change.' };
  }
  // Adding to a weekly summary (same person, more shared) is stricter: in effect now, like a new term.
  if (!cur || (k === 'sum' && sumStricter(cur, v))) {
    s.contract[k] = v;
    delete s.pend[k];
    if (!s.contract.signed && s.contract.call) s.contract.signed = today;
    touch(s);
    return { state: s, now: true, message: 'Added to your Contract. In effect now.' };
  }
  s.pend[k] = { v, label, at: new Date(now + 72 * 3600_000).toISOString() };
  touch(s);
  return { state: s, now: false, message: 'This change waits 72 hours.' };
}

export function cancelPending(s0: AppState, k: ContractKey): AppState {
  const s = clone(s0);
  s.cat[k] = new Date().toISOString();
  delete s.pend[k];
  touch(s);
  return s;
}

/** Log a real conversation with someone in the Seven. The first call of the day brings a short postcard. */
export function logCall(s0: AppState, personId: string, today: DateStr, pools: Pools, rnd: () => number = Math.random): { state: AppState; effect: Effect } {
  let s = clone(s0);
  const p = s.seven.find((x) => x.id === personId);
  if (p) p.last = today;
  let effect: Effect = { toast: p ? `Logged your call with ${p.n}.` : 'Call logged.' };
  if (p && s.callDraw !== today && !s.days[today]?.lapse) {
    s.callDraw = today;
    const r = drawPostcard(s, 'call', today, pools, rnd, 's');
    s = r.state;
    effect = { card: r.card, why: `You called ${p.n}. Reaching out counts.` };
  }
  touch(s);
  return { state: s, effect };
}

/** The person in the Seven who has gone longest without a real talk. */
export function sevenNext(s: AppState) {
  return [...s.seven].sort((a, b) => (a.last ? (b.last ? diffDays(b.last, a.last) : 1) : b.last ? -1 : 0))[0];
}

/** Got through obsessive thoughts with Not Alone: count it, and bring a short postcard (twice a day at most). */
export function rodeItOut(s0: AppState, today: DateStr, pools: Pools, rnd: () => number = Math.random): { state: AppState; card: Drawn | null } {
  let s = clone(s0);
  s.ridden++;
  s.rideDraws = s.rideDraws.date === today ? { date: today, n: s.rideDraws.n + 1 } : { date: today, n: 1 };
  let card: Drawn | null = null;
  if (s.rideDraws.n <= 2) {
    const r = drawPostcard(s, 'crave', today, pools, rnd, 's');
    s = r.state;
    card = r.card;
  }
  touch(s);
  return { state: s, card };
}

// Letters

export const hardLetters = (s: AppState) => s.selfLetters.filter((l) => l.d < 0);

export function allLetters(s: AppState, people: PeopleLetter[]): Letter[] {
  return [
    ...s.selfLetters.filter((l) => l.d > 0).map((l) => ({ id: l.id, d: l.d, f: l.f, x: l.x, self: true })),
    ...people.map((l) => ({ ...l, self: false })),
  ].sort((a, b) => a.d - b.d);
}

export const letterReady = (s: AppState, people: PeopleLetter[], today: DateStr) => allLetters(s, people).find((l) => !s.opened[l.id] && daysSoberOn(s, today) >= l.d);
export const nextLetter = (s: AppState, people: PeopleLetter[]) => allLetters(s, people).find((l) => !s.opened[l.id]);

export function openLetter(s0: AppState, id: string, today: DateStr): AppState {
  if (s0.opened[id]) return s0;
  const s = clone(s0);
  s.opened[id] = daysSoberOn(s, today);
  touch(s);
  return s;
}

export function sealSelfLetter(s0: AppState, d: number, x: string, today: DateStr, from?: string): { state: AppState; letter: SelfLetter } {
  const s = clone(s0);
  const ds = daysSoberOn(s, today);
  if (d > 0 && !LETTER_DAYS.includes(d)) throw new Error('Pick a milestone');
  const letter: SelfLetter = { id: uid('u'), d, f: from || `You, day ${ds}`, w: ds, x: x.trim() };
  s.selfLetters.push(letter);
  touch(s);
  return { state: s, letter };
}

export function addJournal(s0: AppState, x: string, today: DateStr, keepForHardDay: boolean): AppState {
  let s = clone(s0);
  const ds = daysSoberOn(s, today);
  s.journal.push({ date: today, day: ds, x: x.trim() });
  if (keepForHardDay) s = sealSelfLetter(s, -1, x, today, `You, day ${ds}, in a hard moment`).state;
  touch(s);
  return s;
}

// Pass it on

/** Demo stand-in for "fewer than about 50 members in this state". In production this comes from live member counts. */
export const SMALL_REGIONS = ['Wyoming', 'Vermont', 'Alaska', 'North Dakota', 'South Dakota', 'Delaware', 'District of Columbia'];

/** State or country as shown on a signature. Small states show as USA; a city is never shown. */
export const regionLabel = (r: string) => {
  const t = (r || '').trim();
  if (!t) return '';
  return SMALL_REGIONS.includes(t) ? 'USA' : t;
};

export const daysSoberLabel = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'day' : 'days'} sober`;
export const signature = (name: string, region: string, days: number) => [name, regionLabel(region), daysSoberLabel(days)].filter(Boolean).join(' · ');

/** The Pass it on day waiting for a note in this run, if any. */
export function fwdPending(s: AppState, today: DateStr): number {
  const ds = daysSoberOn(s, today);
  const m = FWD.filter((x) => x <= ds).pop();
  return m && !s.sent.some((x) => x.m === m && x.run === s.soberDate) ? m : 0;
}

export function recordSent(s0: AppState, opts: { m: number | null; x: string; signed: boolean; withRegion: boolean }, today: DateStr): AppState {
  const s = clone(s0);
  const ds = daysSoberOn(s, today);
  s.sent.push({
    id: uid('n'),
    m: opts.m,
    run: s.soberDate,
    x: opts.x.trim(),
    n: opts.signed ? s.profile.name.trim() || 'Anonymous' : 'Anonymous',
    g: opts.signed && opts.withRegion ? regionLabel(s.profile.region) : '',
    d: ds,
    date: today,
  });
  touch(s);
  return s;
}

/** Shallow update helper for screens: clone, apply, stamp. */
export function update(s0: AppState, fn: (s: AppState) => void): AppState {
  const s = clone(s0);
  fn(s);
  touch(s);
  return s;
}

export { uid };

/** Remember that something was removed, so merging with an older copy from another phone doesn't bring it back. */
export function markGone(s: AppState, id: string) {
  s.gone[id] = new Date().toISOString();
}
