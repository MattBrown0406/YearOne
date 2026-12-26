import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { attendance, dayKept } from '../plan';
import { answerAppointment, backfill, catchUp, changeContract, checkIn, createInitialState, daysSoberOn, foundation, returnToUse, togglePlanItem, totalBricks, update } from '../state';
import { mergeStates, stampSections } from '../sync';
import type { AppState } from '../types';

// Bug audit, December 9: two-phone merges and kept days.

const T0 = '2026-03-02'; // a Monday
const pools = { people: [], community: [] };
const rnd = () => 0.5;
const fresh = (sober = T0, today = T0): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: '', path: '12step', meds: false, matters: [], kid: '', pet: '', why: '', tone: 'warm', people: false, naloxone: '' },
    soberDate: sober, today,
  });
/** A change the person makes, saved the way the app saves it (store.setState stamps what changed). */
let clock = Date.parse('2026-03-02T08:00:00Z');
const at = () => new Date((clock += 60_000)).toISOString();
const saved = (prev: AppState, next: AppState) => {
  const now = at();
  return { ...stampSections(prev, next, now), updatedAt: now };
};
const edit = (s: AppState, fn: (x: AppState) => void) => saved(s, update(s, fn));
const med = { id: 'm1', n: 'Buprenorphine', times: ['8:00 am'], refill: '2026-04-01', from: T0 };

describe('merging plan, profile and settings', () => {
  it('a medication added on one phone survives the other phone checking in later', () => {
    const base = fresh();
    const a = edit(base, (x) => { x.plan.meds.push(med); x.profile.meds = true; });
    const b = saved(base, checkIn(base, T0, pools, rnd).state);
    for (const m of [mergeStates(a, b), mergeStates(b, a)]) {
      expect(m.plan.meds.map((x) => x.id)).toEqual(['m1']);
      expect(m.profile.meds).toBe(true);
      expect(m.days[T0].in).toBe(true);
    }
  });

  it('a removed medication stays removed', () => {
    const base = edit(fresh(), (x) => { x.plan.meds.push(med); });
    const a = edit(base, (x) => { x.plan.meds = []; });
    const b = saved(base, checkIn(base, T0, pools, rnd).state);
    expect(mergeStates(a, b).plan.meds).toEqual([]);
  });

  it('each setting comes from the phone that changed it last', () => {
    const base = fresh();
    const a = edit(base, (x) => { x.notif.morning = '9:00 am'; });
    const b = edit(base, (x) => { x.warn.signs = ['isolating']; x.meetPref = 'na'; });
    const m = mergeStates(a, b);
    expect(m.notif.morning).toBe('9:00 am');
    expect(m.warn.signs).toEqual(['isolating']);
    expect(m.meetPref).toBe('na');
  });

  it('copies saved before change times existed merge as before (newer copy wins)', () => {
    const base = fresh();
    const a = { ...update(base, (x) => { x.notif.morning = '9:00 am'; }), sat: {} };
    const b = { ...update(base, (x) => { x.notif.morning = '10:00 am'; }), sat: {}, updatedAt: '2099-01-01T00:00:00Z' };
    expect(mergeStates(a, b).notif.morning).toBe('10:00 am');
  });
});

describe('merging the sober date', () => {
  it('a correction to an earlier date stands', () => {
    const today = '2026-12-07';
    const base = fresh(today, today);
    const a = edit(base, (n) => { n.soberDate = '2026-11-01'; backfill(n); });
    const b = saved(base, checkIn(base, today, pools, rnd).state);
    const m = mergeStates(a, b);
    expect(m.soberDate).toBe('2026-11-01');
    expect(daysSoberOn(m, today)).toBe(37);
    expect(mergeStates(b, a).soberDate).toBe('2026-11-01');
  });

  it("a correction to a later date doesn't bring back the days it removed", () => {
    const base = fresh('2026-11-01', '2026-12-05');
    const a = edit(base, (n) => { n.soberDate = '2026-11-20'; backfill(n); });
    const m = mergeStates(a, { ...base, updatedAt: '2099-01-01T00:00:00Z' });
    expect(m.soberDate).toBe('2026-11-20');
    expect(foundation(m)).toBe(foundation(a));
    expect(totalBricks(m)).toBe(totalBricks(a));
  });

  it('a return to use stands, even against a later correction on the other phone', () => {
    const today = '2026-12-07';
    const base = fresh('2026-11-01', '2026-12-01');
    const a = saved(base, returnToUse(base, today));
    const b = edit(base, (n) => { n.soberDate = '2026-10-15'; backfill(n); });
    const m = mergeStates(a, b);
    expect(m.soberDate).toBe(addDays(today, 1));
    expect(m.days[today].lapse).toBe(true);
    // Days laid before the app started stay laid.
    expect(foundation(m)).toBeGreaterThan(0);
  });
});

describe('merging plan answers', () => {
  const withAppt = () => edit(fresh(), (x) => { x.plan.ther.push({ id: 't1', n: 'Therapy', k: 'Therapy', day: 1, time: '7:00 pm', from: T0 } as AppState['plan']['ther'][number]); });

  it('"I didn\'t go" corrected on one phone stands', () => {
    const went = saved(withAppt(), answerAppointment(withAppt(), T0, 't1', 'went', T0, pools, rnd).state);
    const a = saved(went, answerAppointment(went, T0, 't1', 'missed', T0, pools, rnd).state);
    const b = edit(went, (x) => { x.notif.morning = '9:00 am'; });
    for (const m of [mergeStates(a, b), mergeStates(b, a)]) {
      expect(m.plog[T0].t1).toBe(0);
      expect(attendance(m, T0, T0)).toMatchObject({ due: 1, went: 0 });
    }
  });

  it('"moved" corrected to "went" stands', () => {
    const base = withAppt();
    const moved = saved(base, answerAppointment(base, T0, 't1', 'moved', T0, pools, rnd).state);
    const a = saved(moved, answerAppointment(moved, T0, 't1', 'went', T0, pools, rnd).state);
    expect(mergeStates(moved, a).plog[T0].t1).toBe(1);
    expect(mergeStates(a, moved).plog[T0].t1).toBe(1);
  });

  it('a cleared answer stays cleared, and ticks from both phones are kept', () => {
    const base = withAppt();
    const went = saved(base, answerAppointment(base, T0, 't1', 'went', T0, pools, rnd).state);
    const a = saved(went, answerAppointment(went, T0, 't1', null, T0, pools, rnd).state);
    const b = saved(went, togglePlanItem(went, T0, 'm1_0', pools, rnd).state);
    const m = mergeStates(a, b);
    expect(m.plog[T0].t1).toBeUndefined();
    expect(m.plog[T0].m1_0).toBe(1);
  });
});

describe('the Contract on two phones', () => {
  it('a looser change cancelled on one phone stays cancelled after the other applies it', () => {
    const t = Date.parse('2026-03-02T10:00:00Z');
    const s = changeContract(fresh(), 'call', 'p1', 'Call Dave', T0, t).state;
    const a0 = changeContract(s, 'call', '', 'No one', T0, t + 3600e3).state;
    const b = changeContract(a0, 'call', 'p1', 'Call Dave', T0, t + 11 * 3600e3).state;
    const a = catchUp(a0, '2026-03-05', pools, rnd, t + 80 * 3600e3).state;
    expect(a.contract.call).toBe('');
    expect(mergeStates(a, b).contract.call).toBe('p1');
    expect(mergeStates(b, a).contract.call).toBe('p1');
  });
});

describe('kept days', () => {
  it('a service for "any day" this week doesn\'t hold back each day', () => {
    let s = update(fresh(), (x) => { x.plan.svc.push({ id: 'v1', n: 'Walk dogs', w: '', day: -1, time: '', c: '' } as AppState['plan']['svc'][number]); });
    for (let i = 0; i < 4; i++) s = checkIn(s, addDays(T0, i), pools, rnd).state;
    expect(Object.keys(s.kept)).toHaveLength(4);
  });

  it("answering yesterday's appointment the next morning keeps yesterday", () => {
    let s = update(fresh(), (x) => { x.plan.ther.push({ id: 't1', n: 'Therapy', k: 'Therapy', day: 1, time: '7:00 pm', from: T0 } as AppState['plan']['ther'][number]); });
    s = checkIn(s, T0, pools, rnd).state;
    expect(s.kept[T0]).toBeUndefined();
    const r = answerAppointment(s, T0, 't1', 'went', addDays(T0, 1), pools, rnd);
    expect(dayKept(r.state, T0)).toBe(true);
    expect(r.state.kept[T0]).toBe(true);
    expect(r.state.run).toBe(s.run + 1);
    expect(r.effect.card).toBeTruthy();
  });

  it('a late answer three days on, or "didn\'t go", keeps nothing', () => {
    let s = update(fresh(), (x) => { x.plan.ther.push({ id: 't1', n: 'Therapy', k: 'Therapy', day: 1, time: '7:00 pm', from: T0 } as AppState['plan']['ther'][number]); });
    s = checkIn(s, T0, pools, rnd).state;
    expect(answerAppointment(s, T0, 't1', 'went', addDays(T0, 3), pools, rnd).state.kept[T0]).toBeUndefined();
    expect(answerAppointment(s, T0, 't1', 'missed', addDays(T0, 1), pools, rnd).state.kept[T0]).toBeUndefined();
  });
});
