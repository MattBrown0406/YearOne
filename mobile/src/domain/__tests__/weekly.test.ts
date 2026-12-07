import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { notifsFor } from '../reminders';
import { changeContract, createInitialState, migrate, sumStricter } from '../state';
import type { AppState } from '../types';
import {
  activeSigns, askSafe, formatSum, parseSum, refillsDue, reviewDue, reviewWeek, summaryText, warningDue, weekNumbers,
} from '../weekly';

const T0 = '2026-03-02'; // a Monday
const SUN = '2026-03-08';
const fresh = (start = T0): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: 'Ohio', path: '12step', meds: false, matters: [], kid: '', pet: '', why: '', tone: 'warm', people: false, naloxone: '' },
    soberDate: start, today: start,
  });
const at = (date: string, hh: number) => new Date(`${date}T${String(hh).padStart(2, '0')}:30:00`).toISOString();

describe('personal warning signs', () => {
  const setup = () => {
    const s = fresh();
    const today = addDays(T0, 10);
    s.seven = [{ id: 'p1', n: 'Dave', r: '', phone: '555', last: addDays(T0, 2) }];
    s.plan.meds = [{ id: 'm1', n: 'Buprenorphine', times: ['8:00 am'], refill: addDays(T0, 40), from: T0 }];
    return { s, today };
  };

  it('only watches the signs the person picked', () => {
    const { s, today } = setup();
    expect(activeSigns(s, today)).toEqual([]);
    s.warn.signs = ['calls'];
    expect(activeSigns(s, today).map((x) => x.k)).toEqual(['calls']);
  });

  it('sees calls, meetings, check-ins and doses from the record', () => {
    const { s, today } = setup();
    s.warn.signs = ['calls', 'meetings', 'checkins', 'meds'];
    const a = activeSigns(s, today);
    expect(a.map((x) => x.k)).toEqual(['calls', 'meetings', 'checkins', 'meds']);
    expect(a[0].why).toBe('No call logged in 8 days');
    expect(a[2].why).toBe('No check-in on 3 of the last 3 days');
    // A recent call, a meeting, check-ins and doses clear them.
    s.seven[0].last = addDays(today, -1);
    s.plog[addDays(today, -2)] = { xm: 1, m1_0: 1 };
    s.plog[addDays(today, -1)] = { m1_0: 1 };
    s.plog[addDays(today, -3)] = { m1_0: 1 };
    for (let i = 1; i <= 3; i++) s.days[addDays(today, -i)] = { in: true };
    expect(activeSigns(s, today)).toEqual([]);
  });

  it('sees late-night and repeated Not Alone', () => {
    const { s, today } = setup();
    s.warn.signs = ['nights'];
    const now = new Date(`${today}T12:00:00`).getTime();
    s.rides = [{ at: at(addDays(today, -1), 14), b: 6, a: 2 }];
    expect(activeSigns(s, today, now)).toEqual([]);
    s.rides.push({ at: at(addDays(today, -2), 23), b: 8, a: 4 });
    expect(activeSigns(s, today, now)[0].why).toBe('Opened Not Alone late at night 1 time this week');
  });

  it('counts what the person reports themselves, from their latest report this week', () => {
    const { s, today } = setup();
    s.warn.signs = ['isolate', 'sleep'];
    s.warn.self[addDays(today, -9)] = ['isolate', 'sleep']; // too old
    expect(activeSigns(s, today)).toEqual([]);
    s.warn.self[addDays(today, -2)] = ['isolate', 'sleep'];
    expect(activeSigns(s, today).map((x) => x.k)).toEqual(['isolate', 'sleep']);
    s.warn.self[addDays(today, -1)] = []; // the latest report says they've cleared
    expect(activeSigns(s, today)).toEqual([]);
  });

  it('a gentle word only when two or more show, not snoozed, not on a return-to-use day', () => {
    const { s, today } = setup();
    s.warn.signs = ['calls', 'checkins'];
    expect(warningDue(s, today)?.length).toBe(2);
    s.warn.signs = ['calls'];
    expect(warningDue(s, today)).toBeNull();
    s.warn.signs = ['calls', 'checkins'];
    s.warn.snooze = addDays(today, 2);
    expect(warningDue(s, today)).toBeNull();
    expect(warningDue(s, addDays(today, 3))).not.toBeNull();
    s.warn.snooze = null;
    s.days[today] = { lapse: true };
    expect(warningDue(s, today)).toBeNull();
  });

  it('gives new members a few days before watching', () => {
    const s = fresh();
    s.warn.signs = ['calls', 'checkins', 'meetings'];
    s.seven = [{ id: 'p1', n: 'Dave', r: '', phone: '', last: null }];
    expect(activeSigns(s, addDays(T0, 1))).toEqual([]);
  });
});

describe('weekly review', () => {
  it('is due on Sunday, or Monday if Sunday got away, until done', () => {
    const s = fresh(addDays(T0, -7));
    expect(reviewDue(s, addDays(SUN, -1))).toBeNull();
    expect(reviewDue(s, SUN)).toBe(SUN);
    expect(reviewDue(s, addDays(SUN, 1))).toBe(SUN);
    expect(reviewDue(s, addDays(SUN, 2))).toBeNull();
    s.reviews.push({ w: SUN, at: '', win: '', hard: '', ahead: '', next: '' });
    expect(reviewDue(s, SUN)).toBeNull();
  });

  it('a review opened mid-week covers this week; on Monday, the week just ended', () => {
    expect(reviewWeek(addDays(SUN, -1))).toBe(SUN); // Saturday
    expect(reviewWeek(addDays(SUN, -4))).toBe(SUN); // Wednesday
    expect(reviewWeek(SUN)).toBe(SUN);
    expect(reviewWeek(addDays(SUN, 1))).toBe(SUN); // Monday
    expect(reviewWeek(addDays(SUN, 2))).toBe(addDays(SUN, 7)); // Tuesday
  });

  it('waits until someone has been here a few days', () => {
    expect(reviewDue(fresh(addDays(SUN, -1)), SUN)).toBeNull();
  });

  it("adds up the person's week", () => {
    const s = fresh(addDays(T0, -7));
    s.plan.meds = [{ id: 'm1', n: 'Naltrexone', times: ['8:00 am'], refill: addDays(T0, 30), from: T0 }];
    for (let i = 0; i < 7; i++) {
      const d = addDays(T0, i);
      s.days[d] = { in: true };
      if (i < 5) s.kept[d] = true;
      s.plog[d] = { ...(i % 2 ? { xm: 1 } : {}), ...(i < 6 ? { m1_0: 1 } : {}) };
    }
    s.seven = [{ id: 'p1', n: 'Dave', r: '', phone: '', last: addDays(T0, 3) }, { id: 'p2', n: 'Kim', r: '', phone: '', last: addDays(T0, -3) }];
    s.rides = [{ at: at(addDays(T0, 2), 20), b: 7, a: 3 }];
    expect(weekNumbers(s, SUN, SUN)).toMatchObject({ from: T0, kept: 5, checkins: 7, meetings: 3, people: 1, ridden: 1, meds: 86 });
  });

  it('counts rides by the local day, from Monday 00:00 to the end of Sunday', () => {
    const s = fresh(addDays(T0, -7));
    const local = (d: string, h: number, m: number) => new Date(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8)), h, m).toISOString();
    s.rides = [
      { at: local(addDays(T0, -1), 23, 59), b: null, a: null }, // the Sunday before
      { at: local(T0, 0, 0), b: null, a: null },
      { at: local(SUN, 23, 59), b: null, a: null },
      { at: local(addDays(SUN, 1), 0, 0), b: null, a: null }, // the next Monday
    ];
    expect(weekNumbers(s, SUN, addDays(SUN, 1)).ridden).toBe(2);
  });
});

describe('weekly summary (a Contract term)', () => {
  it('shares only the fields the person chose', () => {
    const s = fresh(addDays(T0, -7));
    for (let i = 0; i < 7; i++) { s.days[addDays(T0, i)] = { in: true }; s.kept[addDays(T0, i)] = true; }
    s.plog[T0] = { xm: 2 };
    expect(summaryText(s, SUN, SUN, ['kept', 'meetings'])).toBe('Weekly update from Sam, Mar 2 to Mar 8: 7 of 7 days kept · 2 meetings.');
    const t = summaryText(s, SUN, SUN, ['checkins']);
    expect(t).not.toMatch(/meeting|kept/);
  });

  it('stores and reads the term', () => {
    expect(formatSum('p1', ['meetings', 'kept', 'bogus'])).toBe('p1|kept,meetings');
    expect(parseSum('p1|kept,meetings')).toEqual({ to: 'p1', fields: ['kept', 'meetings'] });
    expect(formatSum('', ['kept'])).toBe('');
  });

  it('sharing more takes effect now; sharing less, or with someone else, waits 72 hours', () => {
    expect(sumStricter('p1|kept', 'p1|kept,meetings')).toBe(true);
    expect(sumStricter('p1|kept,meetings', 'p1|kept')).toBe(false);
    expect(sumStricter('p1|kept', 'p2|kept,meetings')).toBe(false);
    let s = fresh();
    let r = changeContract(s, 'sum', 'p1|kept', 'Weekly summary to Dave', T0);
    expect(r.now).toBe(true);
    s = r.state;
    r = changeContract(s, 'sum', 'p1|kept,meetings', 'More in the summary', T0);
    expect(r.now).toBe(true);
    expect(r.state.contract.sum).toBe('p1|kept,meetings');
    r = changeContract(r.state, 'sum', '', 'No weekly summary', T0);
    expect(r.now).toBe(false);
    expect(r.state.contract.sum).toBe('p1|kept,meetings');
    expect(r.state.pend.sum?.v).toBe('');
  });

  it('telling someone about warning signs: on now, off after 72 hours', () => {
    let r = changeContract(fresh(), 'warn', 'p1', 'Text Dave when my warning signs show', T0);
    expect(r.now).toBe(true);
    r = changeContract(r.state, 'warn', '', 'Warning signs: only me', T0);
    expect(r.now).toBe(false);
  });
});

describe('medication refills', () => {
  it('heads-up 5 and 2 days ahead, discreet by default', () => {
    const s = fresh();
    s.plan.meds = [{ id: 'm1', n: 'Buprenorphine', times: [], refill: addDays(T0, 5), from: T0 }];
    const kinds = (d: string) => notifsFor(s, d).filter((n) => n.kind === 'refill');
    expect(kinds(T0).map((n) => n.body)).toEqual(['A reminder you set: time to call the pharmacy.']);
    expect(kinds(addDays(T0, 1))).toEqual([]);
    expect(kinds(addDays(T0, 3))).toHaveLength(1);
    s.notif.discreet = false;
    expect(kinds(T0)[0].body).toBe("Buprenorphine runs out in 5 days. Call your pharmacy or prescriber today so there's no gap.");
  });

  it('lists refills due within 5 days, soonest first', () => {
    const s = fresh();
    s.plan.meds = [
      { id: 'a', n: 'A', times: [], refill: addDays(T0, 9), from: T0 },
      { id: 'b', n: 'B', times: [], refill: addDays(T0, 4), from: T0 },
      { id: 'c', n: 'C', times: [], refill: addDays(T0, -1), from: T0 },
    ];
    expect(refillsDue(s, T0).map((x) => [x.m.id, x.left])).toEqual([['c', -1], ['b', 4]]);
  });
});

describe('weekly review reminder', () => {
  it('Sunday evening, until the review is done', () => {
    const s = fresh(addDays(T0, -7));
    const rv = (d: string) => notifsFor(s, d).filter((n) => n.kind === 'review');
    expect(rv(SUN)).toHaveLength(1);
    expect(rv(SUN)[0].t).toBe('7:00 pm');
    expect(rv(addDays(SUN, -1))).toEqual([]);
    s.reviews.push({ w: SUN, at: '', win: '', hard: '', ahead: '', next: '' });
    expect(rv(SUN)).toEqual([]);
  });
});

describe('are you safe right now?', () => {
  it('asks late at night, or the second time in a day', () => {
    const s = fresh();
    expect(askSafe(s, T0, new Date(`${T0}T15:00:00`))).toBe(false);
    expect(askSafe(s, T0, new Date(`${T0}T23:10:00`))).toBe(true);
    expect(askSafe(s, T0, new Date(`${T0}T03:10:00`))).toBe(true);
    s.rides = [{ at: at(T0, 9), b: 5, a: 2 }];
    expect(askSafe(s, T0, new Date(`${T0}T15:00:00`))).toBe(true);
  });
});

describe('older saves', () => {
  it('get the new fields', () => {
    const raw = JSON.parse(JSON.stringify(fresh()));
    delete raw.warn; delete raw.reviews; delete raw.contract.warn; delete raw.contract.sum; delete raw.profile.naloxone; delete raw.notif.k.review;
    const s = migrate(raw, T0)!;
    expect(s.warn).toEqual({ signs: [], self: {}, snooze: null, told: null });
    expect(s.reviews).toEqual([]);
    expect(s.contract.warn).toBe('');
    expect(s.contract.sum).toBe('');
    expect(s.profile.naloxone).toBe('');
    expect(s.notif.k.review).toBe(true);
  });
});
