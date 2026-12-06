import { describe, expect, it } from 'vitest';
import { addDays, diffDays, isValidDate, tfmt, tmin } from '../dates';
import { bump, knock } from '../level';
import { LIB, drawPostcard, fits, makeCtx, odds } from '../postcards';
import { dayKept, due, weekStats } from '../plan';
import { notifsFor } from '../reminders';
import {
  awardMilestones, catchUp, changeContract, checkIn, createInitialState, daysSoberOn, foundation, fwdPending,
  recordSent, returnToUse, runBricks, signature, togglePlanItem, rodeItOut, logCall, rungState, update,
} from '../state';
import { wallRows, rowUnits, stoneUnits, WALL_U } from '../wall';
import type { AppState } from '../types';
import { mergeStates } from '../sync';
import { fill, makeCtx as ctxOf } from '../postcards';
import { inQuiet } from '../reminders';
import { migrate } from '../state';

const T0 = '2026-03-02'; // a Monday
const pools = { people: [], community: [] };
const rnd = () => 0.5;
const fresh = (soberDate = T0, today = T0): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: 'Ohio', path: '12step', meds: false, matters: ['kids'], kid: 'Mia', pet: '', why: 'my kids', tone: 'warm', people: false, naloxone: '' },
    soberDate, today,
  });

describe('dates', () => {
  it('adds and diffs across DST and month ends', () => {
    expect(addDays('2026-03-07', 2)).toBe('2026-03-09');
    expect(diffDays('2026-03-01', '2026-11-08')).toBe(252);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
  it('validates dates and times', () => {
    expect(isValidDate('2026-02-30')).toBe(false);
    expect(isValidDate('2026-02-28')).toBe(true);
    expect(tmin('8:00 am')).toBe(480);
    expect(tmin('12:15 am')).toBe(15);
    expect(tmin('12:00 pm')).toBe(720);
    expect(tmin('13:00 pm')).toBe(null);
    expect(tmin('0:30 am')).toBe(null);
    expect(tfmt(-30)).toBe('11:30 pm');
  });
});

describe('level', () => {
  it('climbs every 7 kept days and restores the earlier level after 3', () => {
    const s = fresh();
    for (let i = 0; i < 21; i++) bump(s);
    expect(s.level).toBe(4);
    knock(s);
    expect([s.level, s.prior, s.run]).toEqual([1, 4, 0]);
    bump(s); bump(s);
    expect(s.level).toBe(1);
    bump(s);
    expect([s.level, s.prior]).toEqual([4, 0]);
  });
  it('odds add to 100', () => {
    for (let L = 1; L <= 10; L++) { const o = odds(L); expect(o.b + o.m + o.s).toBe(100); }
  });
});

describe('wall', () => {
  it('covers days 1..365 once, with 365 alone on top, and every row fits', () => {
    const rows = wallRows();
    const all = rows.flat();
    expect(all.length).toBe(365);
    expect(new Set(all).size).toBe(365);
    expect(rows[rows.length - 1]).toEqual([365]);
    rows.slice(0, -1).forEach((r) => {
      expect(rowUnits(r)).toBeLessThanOrEqual(WALL_U);
      expect(Number.isInteger(stoneUnits(r) * 2)).toBe(true);
    });
    [30, 60, 90, 180, 270].forEach((m) => {
      const r = rows.find((x) => x.includes(m))!;
      expect(r.indexOf(m)).toBe(7); // centre of a 15-day row
    });
  });
});

describe('library', () => {
  it('has 148 messages and no forbidden language', () => {
    expect(LIB.length).toBe(148);
    const bad = /relapse is (a )?part of|slip|craving|everyone has setbacks/i;
    LIB.forEach((m) => expect(bad.test(m.x)).toBe(false));
  });
  it('never fills a token the profile cannot supply', () => {
    const s = fresh();
    s.profile.kid = '';
    const c = makeCtx(s, 'day', T0);
    LIB.filter((m) => m.x.includes('{kid}')).forEach((m) => expect(fits(m, c)).toBe(false));
  });
  it('draws a postcard and records it', () => {
    let s = fresh();
    for (let i = 0; i < 200; i++) {
      const r = drawPostcard(s, 'day', addDays(T0, i % 40), pools, Math.random);
      expect(r.card.x).not.toMatch(/\{\w+\}/);
      s = r.state;
    }
    expect(s.cards).toBe(200);
    expect(s.draws.length).toBe(60);
  });
  it('gives the milestone card once per run', () => {
    const s = fresh(addDays(T0, -29), T0); // day 30
    const a = drawPostcard(s, 'day', T0, pools, rnd);
    expect(LIB.find((m) => m.id === a.card.id)?.ms).toBe(30);
    const b = drawPostcard(a.state, 'day', T0, pools, rnd);
    expect(LIB.find((m) => m.id === b.card.id)?.ms).toBeUndefined();
  });
});

describe('check-in and plan', () => {
  it('keeps the day once checked in with nothing else due, and draws one postcard', () => {
    const r = checkIn(fresh(), T0, pools, rnd);
    expect(r.state.kept[T0]).toBe(true);
    expect(r.effect.card).toBeTruthy();
    expect(r.state.run).toBe(1);
    const again = checkIn(r.state, T0, pools, rnd);
    expect(again.state.run).toBe(1);
    expect(again.effect.card).toBeUndefined();
  });
  it('needs today\'s plan items too', () => {
    let s = update(fresh(), (x) => { x.plan.meds.push({ id: 'm1', n: 'Med', times: ['8:00 am', '8:00 pm'], refill: addDays(T0, 30) }); });
    s = checkIn(s, T0, pools, rnd).state;
    expect(s.kept[T0]).toBeUndefined();
    s = togglePlanItem(s, T0, 'm1_0', pools, rnd).state;
    expect(dayKept(s, T0)).toBe(false);
    const r = togglePlanItem(s, T0, 'm1_1', pools, rnd);
    expect(r.state.kept[T0]).toBe(true);
    expect(r.effect.card).toBeTruthy();
  });
  it('counts plan items only from the day they were added', () => {
    const s = update(fresh(), (x) => { x.plan.ther.push({ id: 't1', n: 'Therapy', k: 'Therapy', day: 1, time: '5:00 pm', from: addDays(T0, 7) }); });
    expect(due(s, T0).length).toBe(0);
    expect(due(s, addDays(T0, 7)).length).toBe(1);
    expect(weekStats(s, T0, addDays(T0, 6)).ther[1]).toBe(0);
  });
  it('shows a weekly any-day service until done, then only on the day it was done', () => {
    let s = update(fresh(), (x) => { x.plan.svc.push({ id: 'v1', n: 'Walk dogs', w: 'Shelter', day: -1, time: '', c: 'Community' }); });
    expect(due(s, T0).some((i) => i.key === 'v1')).toBe(true);
    s = togglePlanItem(s, T0, 'v1', pools, rnd).state;
    expect(due(s, T0).some((i) => i.key === 'v1')).toBe(true);
    expect(due(s, addDays(T0, 1)).some((i) => i.key === 'v1')).toBe(false);
    expect(due(s, addDays(T0, 7)).some((i) => i.key === 'v1')).toBe(true);
  });
});

describe('return to use', () => {
  it('resets the date to tomorrow, keeps bricks, and marks one day farther', () => {
    let s = fresh();
    for (let i = 0; i < 10; i++) s = checkIn(s, addDays(T0, i), pools, Math.random).state;
    const d = addDays(T0, 10);
    expect(daysSoberOn(s, d)).toBe(11);
    s = returnToUse(s, d);
    expect(s.soberDate).toBe(addDays(d, 1));
    expect(daysSoberOn(s, d)).toBe(0);
    expect(s.beat).toBe(11);
    expect(s.level).toBe(1);
    expect(foundation(s)).toBe(10);
    expect(runBricks(s, d)).toBe(0);
    expect(returnToUse(s, d)).toBe(s); // idempotent
    expect(notifsFor(s, d)).toEqual([]);
    const c = checkIn(s, d, pools, rnd);
    expect(c.state.days[d].in).toBeFalsy();
  });
  it('celebrates reaching one day farther, once', () => {
    let s = returnToUse(fresh(), addDays(T0, 10)); // beat 11
    const day11 = addDays(s.soberDate, 10);
    const a = awardMilestones(s, day11);
    expect(a.queue).toEqual(['beat']);
    expect(awardMilestones(a.state, day11).queue).toEqual([]);
  });
});

describe('milestones', () => {
  it('queues crossed milestones in order and records medals', () => {
    const s = fresh(addDays(T0, -59)); // day 60 today
    const a = awardMilestones(s, T0);
    expect(a.queue).toEqual([60]);
    expect(a.state.medals.map((m) => m.m)).toEqual([30, 60]);
  });
});

describe('contract', () => {
  it('first setting is immediate, changes wait 72 hours', () => {
    let s = fresh();
    let r = changeContract(s, 'call', 'Dave', 'Call Dave', T0);
    expect(r.now).toBe(true);
    s = r.state;
    expect(s.contract.signed).toBe(T0);
    const t = new Date(2026, 2, 2, 23, 50).getTime();
    r = changeContract(s, 'call', 'Kayla', 'Call Kayla', T0, t);
    expect(r.now).toBe(false);
    expect(r.state.contract.call).toBe('Dave');
    // Not after 48 hours: a full 72.
    expect(catchUp(r.state, addDays(T0, 3), pools, rnd, t + 48 * 3600_000).state.contract.call).toBe('Dave');
    const c = catchUp(r.state, addDays(T0, 3), pools, rnd, t + 72 * 3600_000);
    expect(c.state.contract.call).toBe('Kayla');
    expect(c.state.pend.call).toBeUndefined();
  });
});

describe('weekly evaluation', () => {
  it('scores finished weeks and counts kept ones', () => {
    let s = update(fresh(), (x) => { x.plan.meet.target = 1; x.plan.inTarget = 1; });
    s = update(s, (x) => { x.plog[T0] = { xm: 1 }; });
    const r = catchUp(s, addDays(T0, 8), pools, rnd);
    expect(r.state.wkScores[T0]).toBe(100);
    expect(r.state.keptWeeks).toBe(1);
    expect(r.effects.some((e) => e.card)).toBe(true);
    const again = catchUp(r.state, addDays(T0, 8), pools, rnd);
    expect(again.state.keptWeeks).toBe(1);
  });
});

describe('reminders', () => {
  it('caps non-dose reminders at 4, respects quiet hours, keeps dose times', () => {
    const s = update(fresh(), (x) => {
      x.plan.meds.push({ id: 'm1', n: 'Med', times: ['8:00 am', '11:00 pm'], refill: T0 });
      x.plan.meet.home = 'Home'; x.plan.meet.hday = 1; x.plan.meet.htime = '6:00 am';
      x.storms.push({ id: 's1', n: 'Anniversary', date: T0, p: '' });
      x.plan.svc.push({ id: 'v1', n: 'Walk', w: '', day: 1, time: '9:00 am', c: '' });
      x.plan.ther.push({ id: 't1', n: 'Therapy', k: 'Therapy', day: 1, time: '3:00 pm' });
    });
    const n = notifsFor(s, T0);
    expect(n.filter((x) => x.kind !== 'meds').length).toBeLessThanOrEqual(4);
    expect(n.some((x) => x.kind === 'meds' && x.t === '11:00 pm')).toBe(true);
    expect(n.some((x) => x.v === tmin('5:00 am'))).toBe(false); // home group reminder is in quiet hours
    expect(n.find((x) => x.kind === 'morning')!.body).toContain('8:00 am reminder');
    n.forEach((x) => expect(/sober|recovery|drink|drug|use/i.test(x.body)).toBe(false));
  });
});

describe('pass it on', () => {
  it('signs with first name, state and days; small states show USA', () => {
    expect(signature('Sam', 'Ohio', 42)).toBe('Sam · Ohio · 42 days sober');
    expect(signature('Sam', 'Wyoming', 1)).toBe('Sam · USA · 1 day sober');
    expect(signature('Sam', '', 1200)).toBe('Sam · 1,200 days sober');
  });
  it('asks once per Pass it on day per run', () => {
    const s = fresh(addDays(T0, -6)); // day 7
    expect(fwdPending(s, T0)).toBe(7);
    const r = recordSent(s, { m: 7, x: 'Keep going', signed: true, withRegion: true }, T0);
    expect(fwdPending(r, T0)).toBe(0);
    expect(r.sent[0].g).toBe('Ohio');
  });
});

describe('other rewards', () => {
  it('limits ride-it-out postcards to two a day', () => {
    let s = fresh();
    const a = rodeItOut(s, T0, pools, rnd); s = a.state;
    const b = rodeItOut(s, T0, pools, rnd); s = b.state;
    const c = rodeItOut(s, T0, pools, rnd);
    expect([!!a.card, !!b.card, !!c.card]).toEqual([true, true, false]);
    expect(c.state.ridden).toBe(3);
  });
  it('one call postcard a day', () => {
    let s = update(fresh(), (x) => { x.seven.push({ id: 'p1', n: 'Dave', r: 'sponsor', phone: '', last: null }); });
    const a = logCall(s, 'p1', T0, pools, rnd);
    expect(a.effect.card).toBeTruthy();
    const b = logCall(a.state, 'p1', T0, pools, rnd);
    expect(b.effect.card).toBeUndefined();
    expect(b.state.seven[0].last).toBe(T0);
  });
  it('ladder rungs pause after a return to use and return after two weeks', () => {
    let s = update(fresh(addDays(T0, -29)), (x) => { x.rungs.push({ id: 'r1', d: 30, x: 'Dinner out' }); });
    s = catchUp(s, T0, pools, rnd).state;
    expect(rungState(s, 'r1', 30, T0)).toBe('on');
    s = returnToUse(s, T0);
    expect(rungState(s, 'r1', 30, addDays(T0, 5))).toBe('paused');
    expect(rungState(s, 'r1', 30, addDays(T0, 14))).toBe('on');
  });
});

describe('starting with days already sober', () => {
  it('lays bricks for days before the app, without keeping them', () => {
    const s = fresh(addDays(T0, -29), T0);
    expect(runBricks(s, T0)).toBe(29);
    expect(Object.keys(s.kept).length).toBe(0);
    const r = returnToUse(s, T0);
    expect(foundation(r)).toBe(29);
  });
});

describe('audit fixes', () => {
  it('keeps "$" in someone\'s own words', () => {
    const s = update(fresh(), (x) => { x.profile.why = "saving $$ for my kids' $& future"; });
    expect(fill('For {why}.', ctxOf(s, 'day', T0))).toBe("For saving $$ for my kids' $& future.");
  });
  it('never drops a dose that shares the morning time inside quiet hours', () => {
    const s = update(fresh(), (x) => { x.notif.morning = '6:30 am'; x.plan.meds.push({ id: 'm1', n: 'Med', times: ['6:30 am'], refill: T0 }); });
    const n = notifsFor(s, T0);
    expect(n.some((x) => x.kind === 'meds' && x.t === '6:30 am')).toBe(true);
  });
  it('treats equal quiet start and end as no quiet hours', () => {
    const s = update(fresh(), (x) => { x.notif.quietStart = '10:00 pm'; x.notif.quietEnd = '10:00 pm'; });
    expect(inQuiet(600, s.notif)).toBe(false);
    expect(notifsFor(s, T0).length).toBeGreaterThan(0);
  });
  it('does not count a service in a week before its day came round', () => {
    const s = update(fresh(), (x) => { x.plan.svc.push({ id: 'v1', n: 'Setup', w: '', day: 1, time: '', c: '', from: addDays(T0, 2) }); });
    expect(weekStats(s, T0, addDays(T0, 6)).svc).toEqual([0, 0]);
    expect(weekStats(s, addDays(T0, 7), addDays(T0, 13)).svc).toEqual([0, 1]);
  });
  it('on a return-to-use day, a ride-it-out card has no day count and fits the moment', () => {
    let s = returnToUse(fresh(addDays(T0, -20)), T0);
    for (let i = 0; i < 30; i++) {
      const r = rodeItOut(s, T0, pools, Math.random);
      if (r.card) {
        const m = LIB.find((x) => x.id === r.card!.id)!;
        expect(m.x.includes('{day}')).toBe(false);
        expect(m.ev === 'crave' || m.cb).toBeTruthy();
      }
      s = update(r.state, (x) => { x.rideDraws = { date: null, n: 0 }; });
    }
  });
  it('brings people and community cards back once all have been heard', () => {
    let s = update(fresh(), (x) => { x.profile.people = true; });
    const people = [{ id: 'p1', f: 'Kayla', r: '', t: 's' as const, x: 'Hi', audioPath: null, duration: null }];
    let seen = 0;
    for (let i = 0; i < 80; i++) { const r = drawPostcard(s, 'day', T0, { people, community: [] }, Math.random, 's'); if (r.card.id === 'p1') seen++; s = r.state; }
    expect(seen).toBeGreaterThan(3);
  });
  it('migrate repairs a missing start date', () => {
    const raw = { ...fresh(), startDate: null } as unknown;
    const m = migrate(raw, T0)!;
    expect(m.startDate).toBe(T0);
    expect(() => catchUp(m, T0, pools, rnd)).not.toThrow();
  });
});

describe('merging two phones', () => {
  it('keeps check-ins from both and lets a return to use stand', () => {
    const base = fresh(addDays(T0, -5), T0);
    const a = checkIn(base, T0, pools, rnd).state;
    const b = { ...returnToUse(base, addDays(T0, -1)), updatedAt: '2000-01-01T00:00:00.000Z' };
    const m = mergeStates(a, b);
    expect(m.soberDate).toBe(T0);
    expect(m.days[addDays(T0, -1)].lapse).toBe(true);
    expect(m.days[T0].in).toBe(true);
    expect(m.beat).toBe(b.beat);
    expect(m.level).toBe(1);
  });
  it('unions letters, notes and journal, and keeps the newer plan', () => {
    const base = fresh();
    const a = { ...update(base, (x) => { x.selfLetters.push({ id: 'u1', d: 30, f: 'me', w: 1, x: 'a' }); x.plan.meet.target = 5; }), updatedAt: '2030-01-01T00:00:00.000Z' };
    const b = { ...update(base, (x) => { x.selfLetters.push({ id: 'u2', d: 60, f: 'me', w: 1, x: 'b' }); x.journal.push({ date: T0, day: 1, x: 'j' }); }), updatedAt: '2029-01-01T00:00:00.000Z' };
    const m = mergeStates(a, b);
    expect(m.selfLetters.map((l) => l.id).sort()).toEqual(['u1', 'u2']);
    expect(m.journal.length).toBe(1);
    expect(m.plan.meet.target).toBe(5);
  });
  it('keeps a level earned on the other phone when the newer copy only changed a setting', () => {
    const base = { ...fresh(addDays(T0, -20), addDays(T0, -20)), run: 6, level: 1 };
    // Phone A keeps a day: the 7th kept day of the run brings level 2.
    const a = { ...update(base, (x) => { x.kept[T0] = true; x.run = 7; x.level = 2; }), updatedAt: '2029-01-01T00:00:00.000Z' };
    // Phone B, later, with the older copy, only changes a reminder time.
    const b = { ...update(base, (x) => { x.notif.morning = '9:00 am'; }), updatedAt: '2030-01-01T00:00:00.000Z' };
    const m = mergeStates(a, b);
    expect(m.level).toBe(2);
    expect(m.run).toBe(7);
    expect(m.notif.morning).toBe('9:00 am');
    expect(mergeStates(b, a).level).toBe(2);
  });
});

describe('long-term sobriety', () => {
  it('counts every day since the sober date, not just the last year', () => {
    const s = fresh('2003-03-01', T0);
    expect(runBricks(s, T0)).toBe(daysSoberOn(s, T0) - 1); // today isn't checked in yet
    const c = checkIn(s, T0, pools, rnd).state;
    expect(runBricks(c, T0)).toBe(daysSoberOn(c, T0));
  });
});
