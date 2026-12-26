import { describe, expect, it } from 'vitest';
import { addExp, expPick, logRide, removeExp, rideEvidence, rideEvidenceLine, yearEvidence } from '../moment';
import { createInitialState, migrate } from '../state';
import { mergeStates } from '../sync';
import type { AppState } from '../types';

const T0 = '2026-03-02';
const fresh = (soberDate = T0, today = T0): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: 'Ohio', path: '12step', meds: false, matters: [], kid: '', pet: '', why: '', tone: 'warm', people: false, naloxone: '' },
    soberDate, today,
  });

describe('Not Alone: proof that it passes', () => {
  it('records ratings, clamped to 0–10', () => {
    const s = logRide(fresh(), 14, -2, '2026-03-02T20:00:00Z');
    expect(s.rides).toEqual([{ at: '2026-03-02T20:00:00Z', b: 10, a: 0 }]);
  });

  it('needs two rated times before it shows evidence', () => {
    let s = logRide(fresh(), 8, 3, 'a');
    expect(rideEvidenceLine(s.rides, 1)).toBeNull();
    s = logRide(s, null, null, 'b'); // not rated: doesn't count
    expect(rideEvidenceLine(s.rides, 2)).toBeNull();
    s = logRide(s, 9, 4, 'c');
    expect(rideEvidence(s.rides)).toEqual({ n: 2, before: 8.5, after: 3.5, eased: 2 });
    expect(rideEvidenceLine(s.rides, 3)).toBe('Every one of the last 2 times, it eased: on average from 8.5 to 3.5 out of 10. You\'ve gotten through it 3 times in all, not alone.');
  });

  it('says how many times eased when not every time did', () => {
    let s = fresh();
    s = logRide(s, 8, 2, 'a');
    s = logRide(s, 6, 6, 'b');
    s = logRide(s, 7, 3, 'c');
    expect(rideEvidenceLine(s.rides, 3)).toMatch(/^2 of the last 3 times, it eased: on average from 7 to 3.7 out of 10/);
  });

  it('leaves out the averages when they did not go down, so the line never contradicts itself', () => {
    let s = logRide(fresh(), 8, 3, 'a');
    s = logRide(s, 2, 9, 'b');
    expect(rideEvidenceLine(s.rides, 2)).toBe("1 of the last 2 times, it eased. You've gotten through it 2 times in all, not alone.");
  });

  it('never shames when it did not ease', () => {
    let s = logRide(fresh(), 5, 5, 'a');
    s = logRide(s, 6, 7, 'b');
    expect(rideEvidenceLine(s.rides, 2)).toBe("You've stayed with it 2 times and you're still here. You've gotten through it 2 times in all, not alone.");
  });

  it('uses the last ten rated times', () => {
    let s = fresh();
    for (let k = 0; k < 15; k++) s = logRide(s, k < 5 ? 10 : 6, k < 5 ? 10 : 2, `t${String(k).padStart(2, '0')}`);
    expect(rideEvidence(s.rides)).toMatchObject({ n: 10, before: 6, after: 2, eased: 10 });
  });
});

describe('What my experience shows me', () => {
  it('adds trimmed lines and removes them', () => {
    let s = addExp(fresh(), 'cost', '  Lost my license  ');
    s = addExp(s, 'cost', '   ');
    s = addExp(s, 'gain', 'My daughter calls me again');
    expect(s.exp.cost.map((e) => e.x)).toEqual(['Lost my license']);
    s = removeExp(s, 'cost', s.exp.cost[0].id);
    expect(s.exp.cost).toEqual([]);
    expect(s.exp.gain).toHaveLength(1);
  });

  it('turns through a long list a few at a time', () => {
    const items = ['a', 'b', 'c', 'd', 'e'].map((x) => ({ id: x, x }));
    expect(expPick(items, 0).map((e) => e.x)).toEqual(['a', 'b', 'c']);
    expect(expPick(items, 4).map((e) => e.x)).toEqual(['e', 'a', 'b']);
    expect(expPick(items.slice(0, 2), 7)).toHaveLength(2);
  });

  it("builds evidence from the person's own record", () => {
    const s = fresh('2026-02-01', T0);
    s.startDate = '2026-03-01'; // joined the day before
    s.days['2026-03-01'] = { in: true };
    s.days[T0] = { in: true };
    s.plog[T0] = { xm: 2 };
    s.ridden = 3;
    s.seven = [{ id: 'p1', n: 'Dave', r: '', phone: '', last: T0 }];
    expect(yearEvidence(s, T0, 2)).toEqual([
      '30 days sober in this stretch',
      '2 honest check-ins',
      '2 meetings on your plan',
      'Got through obsessive thoughts 3 times, and still here',
      '2 messages from your people',
      'Real talks with 1 person in your Seven',
    ]);
  });
});

describe('sync and migration of the new fields', () => {
  it('older saved states get empty lists', () => {
    const raw = JSON.parse(JSON.stringify(fresh()));
    delete raw.rides; delete raw.exp; delete raw.meetPref;
    const s = migrate(raw, T0)!;
    expect(s.rides).toEqual([]);
    expect(s.exp).toEqual({ cost: [], gain: [] });
    expect(s.meetPref).toBe('');
  });

  it('merging two phones keeps every ride and every line', () => {
    const base = fresh();
    const a = addExp(logRide(base, 8, 3, '2026-03-02T10:00:00Z'), 'cost', 'From phone A');
    const b = addExp(logRide(base, 9, 2, '2026-03-02T11:00:00Z'), 'gain', 'From phone B');
    const m = mergeStates(a, b);
    expect(m.rides.map((r) => r.at)).toEqual(['2026-03-02T10:00:00Z', '2026-03-02T11:00:00Z']);
    expect(m.exp.cost.map((e) => e.x)).toEqual(['From phone A']);
    expect(m.exp.gain.map((e) => e.x)).toEqual(['From phone B']);
  });
});
