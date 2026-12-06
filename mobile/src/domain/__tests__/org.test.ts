import { describe, expect, it } from 'vitest';
import { addDays } from '../dates';
import { memberDay, memberDays } from '../org';
import { createInitialState } from '../state';
import type { AppState } from '../types';

const T0 = '2026-03-02';
const fresh = (start = T0): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: 'Ohio', path: '12step', meds: true, matters: [], kid: '', pet: '', why: 'my kids', tone: 'warm', people: false, naloxone: '' },
    soberDate: addDays(start, -40), today: start,
  });

describe('treatment center daily summaries', () => {
  it('counts only, from the record, numbered from discharge', () => {
    const s = fresh();
    s.plan.meds = [{ id: 'm1', n: 'Buprenorphine 8 mg', times: ['8:00 am', '8:00 pm'], refill: addDays(T0, 20), from: T0 }];
    s.days[T0] = { in: true };
    s.kept[T0] = true;
    s.plog[T0] = { m1_0: 1, xm: 2 };
    s.rides = [{ at: new Date(`${T0}T21:00:00`).toISOString(), b: 8, a: 3 }, { at: new Date(`${T0}T22:00:00`).toISOString(), b: 6, a: null }];
    s.seven = [{ id: 'p', n: 'Dave', r: 'sponsor', phone: '555', last: T0 }];
    const row = memberDay(s, T0, addDays(T0, -10));
    expect(row).toEqual({
      d: 10, checked_in: true, lapse: false, kept: true, meetings: 2, plan_due: 2, plan_done: 1,
      doses_due: 2, doses_taken: 1, rides: 2, ride_before: 8, ride_after: 3, seven: 1, appts_due: 0, appts_went: 0,
    });
    // Nothing anyone wrote, and no names, ever.
    const text = JSON.stringify(row);
    for (const secret of ['Dave', 'sponsor', 'Buprenorphine', 'my kids', 'Sam', '555']) expect(text).not.toContain(secret);
  });

  it('a return to use is a lapse, never a check-in', () => {
    const s = fresh();
    s.days[T0] = { lapse: true, in: false };
    expect(memberDay(s, T0, T0)).toMatchObject({ d: 0, lapse: true, checked_in: false });
  });

  it('sends days from discharge, but not before the person started using Year One', () => {
    const s = fresh(); // joined T0, sober 40 days earlier (those days are filled in, but not known day by day)
    const today = addDays(T0, 4);
    const fromDischarge = memberDays(s, addDays(T0, -20), today);
    expect(fromDischarge.map((r) => r.d)).toEqual([20, 21, 22, 23, 24]);
    const dischargedLater = memberDays(s, addDays(T0, 2), today);
    expect(dischargedLater.map((r) => r.d)).toEqual([0, 1, 2]);
    const recent = memberDays(s, addDays(T0, -20), today, addDays(today, -1));
    expect(recent.map((r) => r.d)).toEqual([23, 24]);
  });

  it('not yet discharged: nothing to send', () => {
    const s = fresh();
    expect(memberDays(s, addDays(T0, 30), T0)).toEqual([]);
  });
});

import { drawPostcard } from '../postcards';

describe('messages from a treatment program', () => {
  it('reach someone even if they turned off postcards from their own people', () => {
    const s = fresh();
    s.profile.people = false;
    const family = { id: 'fam', f: 'Mom', r: 'mother', t: 'm' as const, x: 'From Mom', audioPath: null, duration: null };
    const program = { id: 'prog', f: 'The team at Harbor Light', r: 'your treatment program', t: 'm' as const, x: 'We are proud of you', audioPath: null, duration: null, prog: true };
    const seen = new Set<string>();
    let st = s;
    for (let i = 0; i < 40; i++) {
      const r = drawPostcard(st, 'day', addDays(T0, i), { people: [family, program], community: [] }, Math.random, 'm');
      st = r.state;
      if (r.card) seen.add(r.card.id);
    }
    expect(seen.has('prog')).toBe(true);
    expect(seen.has('fam')).toBe(false);
  });
});

import { nearYou } from '../region';

describe('regional alumni groups near you', () => {
  it('matches state names and abbreviations', () => {
    expect(nearYou('Arizona', { name: 'Phoenix area alumni', area: 'Phoenix, AZ' })).toBe(true);
    expect(nearYou('Arizona', { name: 'Arizona alumni', area: '' })).toBe(true);
    expect(nearYou('AZ', { name: 'Desert group', area: 'Tucson, AZ' })).toBe(true);
    expect(nearYou('Arizona', { name: 'Northern California', area: 'Bay Area, CA' })).toBe(false);
    expect(nearYou('California', { name: 'Northern California', area: '' })).toBe(true);
    expect(nearYou('', { name: 'Anything', area: 'AZ' })).toBe(false);
    // "AZ" inside another word isn't Arizona
    expect(nearYou('Arizona', { name: 'Amazing alumni', area: 'Lazy Lake' })).toBe(false);
  });
});
