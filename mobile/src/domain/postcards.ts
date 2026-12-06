import { diffDays, type DateStr } from './dates';
import { LIB_RAW } from './library';
import { MS } from './milestones';
import type { AppState, Drawn, Profile, Tier } from './types';

export type LibMsg = { id: string; t: Tier; x: string; ev?: string; st?: string; path?: string; meds?: boolean; mt?: string; tone?: string; cb?: boolean; sp?: boolean; ms?: number };

export const LIB: LibMsg[] = LIB_RAW.map(([id, t, c, x]) => {
  const o: LibMsg = { id, t, x };
  c.split(';').filter(Boolean).forEach((q) => {
    const [k, v] = q.split('=');
    if (k === 'meds' || k === 'cb' || k === 'sp') o[k] = true;
    else if (k === 'ms') o.ms = Number(v);
    else (o as Record<string, unknown>)[k] = v;
  });
  return o;
});

export const PATHS: [string, string][] = [
  ['12step', '12-step: AA, NA, CA and others'], ['celebrate', 'Celebrate Recovery'], ['dharma', 'Recovery Dharma or Refuge Recovery'],
  ['smart', 'SMART Recovery'], ['lifering', 'LifeRing Secular Recovery'], ['wfs', 'Women for Sobriety'], ['wellbriety', 'Wellbriety'],
  ['faith', 'Faith-based: church or ministry'], ['other', 'Still figuring it out'],
];
const FAMILY: Record<string, string[]> = { '12step': ['12step'], celebrate: ['faith'], dharma: [], smart: ['secular'], lifering: ['secular'], wfs: ['secular'], wellbriety: ['12step'], faith: ['faith'], other: [] };
const FAMLBL: Record<string, string> = { secular: 'secular recovery', faith: 'faith' };
export const MATTERS: [string, string][] = [['kids', 'Kids'], ['family', 'Family'], ['work', 'Work'], ['faith', 'Faith'], ['fitness', 'Fitness'], ['outdoors', 'Outdoors'], ['create', 'Music and art'], ['pets', 'Pets'], ['learning', 'School and learning']];
export const TONES: [string, string][] = [['warm', 'Warm'], ['direct', 'Straight talk'], ['light', 'A little humor']];
const STAGE: Record<string, string> = { landing: 'Landing', build: 'Build', prove: 'Prove', own: 'Own' };

const pathOk = (tag: string, P: Profile) => tag === P.path || (FAMILY[P.path] || []).includes(tag) || (tag === 'faith' && P.matters.includes('faith'));
export const stageOf = (ds: number) => (ds <= 14 ? 'landing' : ds <= 90 ? 'build' : ds <= 180 ? 'prove' : 'own');

export type Ctx = { ev: string; ds: number; st: string; P: Profile; next?: number; left: number; storm: string; comeback: boolean };

export function makeCtx(s: AppState, ev: string, todayStr: DateStr): Ctx {
  const ds = Math.max(0, diffDays(s.soberDate, todayStr) + 1);
  const nx = MS.find((m) => m > ds);
  const st = s.storms.filter((x) => { const g = diffDays(x.date, todayStr); return g >= 0 && g <= 1; }).sort((a, b) => diffDays(a.date, b.date))[0];
  return { ev, ds, st: stageOf(ds), P: s.profile, next: nx, left: nx ? nx - ds : 0, storm: st ? st.n : '', comeback: s.runs.length > 0 && ds <= 21 };
}

/** When every card from a source has been heard, they all come back into the draw (as the library does). */
function refill(heard: Record<string, true>, ids: string[]) {
  if (ids.length && ids.every((id) => heard[id])) ids.forEach((id) => { delete heard[id]; });
}

export function fits(m: LibMsg, c: Ctx): boolean {
  const P = c.P;
  if (m.ms || (m.ev && m.ev !== c.ev) || (m.st && m.st !== c.st) || (m.meds && !P.meds) || (m.mt && !P.matters.includes(m.mt)) || (m.tone && m.tone !== P.tone) || (m.cb && !c.comeback) || (m.sp && !c.storm)) return false;
  if (m.path && !pathOk(m.path, P)) return false;
  const x = m.x;
  // On the day of a return to use (day 0): no day counts, and after riding out obsessive thoughts only
  // messages written for that moment or for starting again.
  if (c.ds === 0 && (x.includes('{day}') || x.includes('{left}') || (c.ev === 'crave' && m.ev !== 'crave' && !m.cb))) return false;
  return !((x.includes('{kid}') && !P.kid.trim()) || (x.includes('{pet}') && !P.pet.trim()) || (x.includes('{why}') && !P.why.trim()) || (x.includes('{next}') && !c.next));
}

const spec = (m: LibMsg) => (['ev', 'st', 'path', 'meds', 'mt', 'tone', 'cb', 'sp'] as const).filter((k) => m[k]).length + (/\{(kid|pet|why|storm)\}/.test(m.x) ? 1 : 0);

export function fill(x: string, c: Ctx): string {
  const P = c.P;
  // Function replacers, so a "$" in someone's own words is never read as a replacement pattern.
  const v: Record<string, string> = {
    name: P.name.trim() || 'friend',
    day: String(c.ds),
    kid: P.kid.trim(),
    pet: P.pet.trim(),
    why: P.why.trim().replace(/[.!]+$/, ''),
    next: String(c.next ?? ''),
    left: String(c.left),
    storm: c.storm,
  };
  const s = x.replace(/\{(name|day|kid|pet|why|next|left|storm)\}/g, (_, k: string) => v[k]);
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function reasons(m: LibMsg, c: Ctx): string[] {
  const r = [`day ${c.ds}`];
  if (m.st) r.push(`${STAGE[m.st]} stage`);
  if (m.ms) r.push('a milestone');
  if (m.path) r.push((PATHS.find((p) => p[0] === m.path) || [])[1] || FAMLBL[m.path] || m.path);
  if (m.meds) r.push('medication');
  if (m.mt) r.push(((MATTERS.find((x) => x[0] === m.mt) || ['', ''])[1] || '').toLowerCase());
  if (m.x.includes('{why}')) r.push('your own reason');
  if (m.tone) r.push(((TONES.find((x) => x[0] === m.tone) || ['', ''])[1] || '').toLowerCase());
  if (m.cb) r.push('starting again');
  if (m.sp) r.push(c.storm);
  return r;
}

/** Odds of each tier by level, rounded so they add up to 100. */
export function odds(level: number) {
  const b = Math.round(3 + level * 1.5);
  const m = Math.round(20 + level * 2.5);
  return { b, m, s: 100 - b - m };
}

export const pickTier = (level: number, rnd: () => number): Tier => {
  const o = odds(level);
  const r = rnd() * 100;
  return r < o.b ? 'b' : r < o.b + o.m ? 'm' : 's';
};

/** A postcard from the person's own people (from the server). */
export type PeopleCard = { id: string; f: string; r: string; t: Tier; x: string; audioPath: string | null; duration: number | null; prog?: boolean };
/** An approved Pass it on note from someone further along. */
export type CommunityCard = { id: string; f: string; r: string; x: string };

type Cand = { src: 'y' | 'p' | 'c'; w: number; lib?: LibMsg; people?: PeopleCard; comm?: CommunityCard };

/**
 * Draw a postcard for an event: a milestone card first if one is due, otherwise a weighted pick from the
 * person's own people (if on), approved community notes and the library, preferring unheard ones.
 */
export function drawPostcard(
  s: AppState,
  ev: string,
  todayStr: DateStr,
  pools: { people: PeopleCard[]; community: CommunityCard[] },
  rnd: () => number = Math.random,
  force?: Tier,
): { card: Drawn; state: AppState } {
  const c = makeCtx(s, ev, todayStr);
  const heard = { ...s.heard };
  const msSeen = { ...s.msSeen };
  const record = (cand: Cand, t: Tier): { card: Drawn; state: AppState } => {
    let card: Drawn;
    if (cand.src === 'y' && cand.lib) card = { id: cand.lib.id, src: 'y', date: todayStr, t, f: 'Year One', x: fill(cand.lib.x, c), why: reasons(cand.lib, c) };
    else if (cand.src === 'p' && cand.people) card = { id: cand.people.id, src: 'p', date: todayStr, t, f: cand.people.f, r: cand.people.r, x: cand.people.x, audioPath: cand.people.audioPath, duration: cand.people.duration };
    else { const n = cand.comm!; card = { id: n.id, src: 'c', date: todayStr, t, f: n.f, r: n.r, x: n.x }; }
    heard[card.id] = true;
    return { card, state: { ...s, heard, msSeen, cards: s.cards + 1, draws: [card, ...s.draws].slice(0, 60) } };
  };

  if (ev === 'test' || ev === 'day') {
    const ms = LIB.filter((m) => m.ms && m.ms <= c.ds && m.ms > c.ds - 7).pop();
    const k = ms ? `${ms.ms}@${s.soberDate}` : '';
    if (ms && !msSeen[k]) { msSeen[k] = true; return record({ src: 'y', w: 1, lib: ms }, ms.t); }
  }

  const tier = force || pickTier(s.level, rnd);
  const order: Tier[] = tier === 'b' ? ['b', 'm', 's'] : tier === 'm' ? ['m', 's'] : ['s'];
  for (const tr of order) {
    const pool: Cand[] = [];
    // Messages from the person's own people, if they chose them; messages from a treatment program they joined, always.
    const mine = pools.people.filter((m) => m.t === tr && (s.profile.people || m.prog));
    if (mine.length) {
      refill(heard, mine.map((m) => m.id));
      mine.filter((m) => !heard[m.id]).forEach((m) => pool.push({ src: 'p', w: 3, people: m }));
    }
    if (ev !== 'call' && tr === 'm') {
      refill(heard, pools.community.map((m) => m.id));
      pools.community.filter((m) => !heard[m.id]).forEach((m) => pool.push({ src: 'c', w: 1.5, comm: m }));
    }
    const lib = LIB.filter((m) => m.t === tr && fits(m, c));
    if (lib.length && lib.every((m) => heard[m.id])) lib.forEach((m) => { delete heard[m.id]; });
    lib.filter((m) => !heard[m.id]).forEach((m) => pool.push({ src: 'y', w: 1 + 2 * spec(m), lib: m }));
    if (pool.length) {
      const tot = pool.reduce((a, x) => a + x.w, 0);
      let r = rnd() * tot;
      const pick = pool.find((x) => (r -= x.w) <= 0) || pool[pool.length - 1];
      return record(pick, tr);
    }
  }
  return record({ src: 'y', w: 1, lib: LIB.find((m) => m.id === 'y118')! }, 's');
}
