import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-constants', () => ({ default: { expoConfig: { version: '1.0.0', ios: { buildNumber: '' } } } }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, Linking: {}, Pressable: () => null, Text: () => null, View: () => null }));
vi.mock('../../lib/supabase', () => ({ supabase: { rpc: vi.fn(() => Promise.resolve({})) } }));

import { fingerprint, scrub } from '../../lib/crash';
import { lifeDue } from '../capital';
import { addDays, parse } from '../dates';
import { memberLife } from '../org';
import { weekStart, weekStats } from '../plan';
import { notifsFor } from '../reminders';
import { shareDay, shareDays } from '../share';
import { answerAppointment, checkIn, createInitialState, returnToUse, saveLife } from '../state';
import { mergeStates } from '../sync';
import type { AppState } from '../types';

const T0 = '2026-03-02';
const pools = { people: [], community: [] };
const fresh = (start = T0): AppState => createInitialState({
  profile: { name: 'Sam', region: 'Ohio', path: '12step', meds: false, matters: [], kid: '', pet: '', why: 'my kids', tone: 'warm', people: true, naloxone: '' },
  soberDate: addDays(start, -40), today: start,
});

describe('error reports carry no personal text', () => {
  it('scrubs emails, phone numbers, ids, tokens and quoted text', () => {
    const out = scrub('TypeError: sam@example.com called 555-867-5309 about "my sponsor Dave" id 3f2b1c4e-1111-2222-3333-444455556666 eyJabc.def.ghi', 300);
    for (const bad of ['sam@example.com', '867', 'Dave', '3f2b1c4e', 'eyJabc']) expect(out).not.toContain(bad);
    expect(out).toContain('TypeError');
  });
  it('fingerprints are stable and 16 hex characters', () => {
    expect(fingerprint('a')).toMatch(/^[0-9a-f]{16}$/);
    expect(fingerprint('a')).toBe(fingerprint('a'));
    expect(fingerprint('a')).not.toBe(fingerprint('b'));
  });
});

describe('sponsor and coach view', () => {
  it('shares counts and yes/no answers, never names or text', () => {
    let s = fresh();
    s.plan.ther = [{ id: 'a1', n: 'Therapy with Dr. Alvarez', k: 'Therapy', day: 1, time: '5:00 pm', from: T0 }];
    s.seven = [{ id: 'p', n: 'Dave', r: 'sponsor', phone: '555', last: T0 }];
    s = checkIn(s, T0, pools).state;
    s = answerAppointment(s, T0, 'a1', 'went', T0, pools).state;
    const row = shareDay(s, T0, T0);
    expect(row).toMatchObject({ day: T0, days: 41, checkins: true, kept: true, appts: '1/1', people: 1, returns: false });
    const text = JSON.stringify(row);
    for (const secret of ['Dave', 'Alvarez', 'sponsor', 'my kids', 'Sam']) expect(text).not.toContain(secret);
  });
  it('days sober only for today; past days only from when Year One started', () => {
    const s = fresh();
    const rows = shareDays(s, addDays(T0, 3));
    expect(rows.map((r) => r.day)).toEqual([T0, addDays(T0, 1), addDays(T0, 2), addDays(T0, 3)]);
    expect(rows.slice(0, -1).every((r) => r.days === null)).toBe(true);
  });
  it('a return to use shows as that, honestly, on that day', () => {
    const s = returnToUse(fresh(), T0);
    expect(shareDay(s, T0, T0)).toMatchObject({ returns: true, checkins: false });
  });
});

describe('life outcomes', () => {
  it('monthly, shared only from joining, coded answers only', () => {
    let s = fresh();
    expect(lifeDue(s, T0)).toBe(true);
    s = saveLife(s, { housing: 'sober', work: 'pt', er: 'no', legal: '', readmit: 'no' }, T0);
    expect(lifeDue(s, addDays(T0, 27))).toBe(false);
    expect(lifeDue(s, addDays(T0, 28))).toBe(true);
    const before = saveLife(s, { housing: 'own', work: 'ft', er: 'no', legal: 'no', readmit: 'no' }, addDays(T0, -10));
    // Joined at noon local time on T0 (a fixed UTC time is already the next day east of UTC+12).
    const rows = memberLife(before, addDays(T0, -5), new Date(parse(T0).getTime() + 12 * 3600e3).toISOString());
    expect(rows).toEqual([{ d: 5, housing: 'sober', work: 'pt', er: 'no', legal: '', readmit: 'no' }]);
  });
  it('answers from two phones are all kept', () => {
    const s = fresh();
    const a = saveLife(s, { housing: 'own', work: 'ft', er: 'no', legal: 'no', readmit: 'no' }, T0);
    const b = saveLife({ ...s, updatedAt: '2030-01-01T00:00:00Z' }, { housing: 'own', work: 'ft', er: 'no', legal: 'no', readmit: 'no' }, addDays(T0, 30));
    expect(mergeStates(a, b).life.map((x) => x.at)).toEqual([T0, addDays(T0, 30)]);
  });
});

describe('Plus', () => {
  it('the weekly review reminder is only for Plus', () => {
    const s = fresh('2026-03-01'); // a Sunday, but the review needs 3 days of use first
    const sunday = '2026-03-08';
    expect(notifsFor(s, sunday).some((n) => n.kind === 'review')).toBe(true);
    expect(notifsFor(s, sunday, { plus: false }).some((n) => n.kind === 'review')).toBe(false);
  });
});

describe('alumni event check-in', () => {
  it('counts as time in person on the plan', () => {
    const s = fresh();
    s.plog[T0] = { ev_123: 1 };
    expect(weekStats(s, weekStart(s, T0), T0).inp[0]).toBe(1);
  });
});
