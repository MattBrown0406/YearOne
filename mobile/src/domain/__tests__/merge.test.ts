import { describe, expect, it } from 'vitest';
import { addExp, logRide, removeExp } from '../moment';
import { changeContract, createInitialState, markGone, update } from '../state';
import { mergeStates } from '../sync';
import type { AppState } from '../types';

const T0 = '2026-03-02';
const fresh = (): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: '', path: '12step', meds: false, matters: [], kid: '', pet: '', why: '', tone: 'warm', people: false, naloxone: '' },
    soberDate: T0, today: T0,
  });
const later = (s: AppState, ms = 1000) => ({ ...s, updatedAt: new Date(Date.parse(s.updatedAt) + ms).toISOString() });

describe('two phones and the Contract', () => {
  it("an older copy can't undo a newer, stricter term, even when it was saved last", () => {
    const base = fresh();
    // Phone A: adds a warn term (takes effect now).
    const a = changeContract(base, 'warn', 'p1', 'Text Dave', T0, Date.parse('2026-03-02T10:00:00Z')).state;
    // Phone B, still holding the old copy, changes an unrelated setting later.
    const b = later(update(base, (x) => { x.notif.morning = '9:00 am'; }), 60_000);
    const m = mergeStates(a, b);
    expect(m.contract.warn).toBe('p1');
    expect(m.notif.morning).toBe('9:00 am');
    expect(mergeStates(b, a).contract.warn).toBe('p1');
  });

  it('a waiting (looser) change travels with its term', () => {
    let a = changeContract(fresh(), 'sum', 'p1|kept', 'Summary', T0, Date.parse('2026-03-02T10:00:00Z')).state;
    a = changeContract(a, 'sum', '', 'No summary', T0, Date.parse('2026-03-02T11:00:00Z')).state;
    const b = later(update(fresh(), (x) => { x.notif.evening = '9:00 pm'; }), 9e6);
    const m = mergeStates(a, b);
    expect(m.contract.sum).toBe('p1|kept');
    expect(m.pend.sum?.v).toBe('');
  });

  it('keeps the earliest signing date', () => {
    const a = update(fresh(), (x) => { x.contract.signed = '2026-03-05'; });
    const b = later(update(fresh(), (x) => { x.contract.signed = '2026-03-03'; }));
    expect(mergeStates(a, b).contract.signed).toBe('2026-03-03');
  });
});

describe('two phones and removals', () => {
  it('something removed on one phone stays removed', () => {
    const base = update(fresh(), (x) => {
      x.seven.push({ id: 'p1', n: 'Dave', r: '', phone: '', last: null });
      x.storms.push({ id: 's1', n: 'Anniversary', date: '2026-04-01', p: '' });
    });
    const withLine = addExp(base, 'cost', 'Lost my job');
    const a = update(removeExp(withLine, 'cost', withLine.exp.cost[0].id), (x) => {
      x.seven = []; markGone(x, 'p1');
      x.storms = []; markGone(x, 's1');
    });
    const b = later(update(withLine, (x) => { x.notif.morning = '9:00 am'; }), 60_000); // old copy, saved last
    const m = mergeStates(a, b);
    expect(m.seven).toEqual([]);
    expect(m.storms).toEqual([]);
    expect(m.exp.cost).toEqual([]);
  });

  it('counts rides from both phones', () => {
    const base = fresh();
    const a = update(logRide(base, 8, 3, '2026-03-02T10:00:00Z'), (x) => { x.ridden = 1; });
    const b = update(logRide(base, 7, 2, '2026-03-02T11:00:00Z'), (x) => { x.ridden = 1; });
    expect(mergeStates(a, b).ridden).toBe(2);
  });
});
