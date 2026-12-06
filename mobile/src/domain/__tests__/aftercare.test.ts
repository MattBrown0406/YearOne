import { describe, expect, it } from 'vitest';
import { capitalDue, missions, parts, total } from '../capital';
import { addDays, parse } from '../dates';
import { planNeeds, stageFor } from '../needs';
import { memberDay } from '../org';
import { attendance, dayKept, due, occursOn, repeatLabel, unanswered, weekStats, weekStart } from '../plan';
import { mergeIntervals, nightsFrom, sleepSign } from '../sleep';
import { answerAppointment, checkIn, createInitialState, saveCapital } from '../state';
import { mergeStates } from '../sync';
import type { AppState, Therapy } from '../types';
import { activeSigns, summaryText, weekNumbers } from '../weekly';

const T0 = '2026-03-02'; // a Monday
const pools = { people: [], community: [] };
const fresh = (soberDaysAgo = 40, start = T0): AppState =>
  createInitialState({
    profile: { name: 'Sam', region: 'Ohio', path: '12step', meds: false, matters: [], kid: '', pet: '', why: '', tone: 'warm', people: true, naloxone: '' },
    soberDate: addDays(start, -soberDaysAgo), today: start,
  });
const appt = (x: Partial<Therapy>): Therapy => ({ id: 'a1', n: 'Therapy with Dr. A', k: 'Therapy', day: 1, time: '5:00 pm', from: T0, ...x });

describe('appointment schedules', () => {
  it('weekly, twice a week, every other week, monthly and once', () => {
    expect(occursOn(appt({ day: 1 }), T0)).toBe(true);
    expect(occursOn(appt({ day: 1 }), addDays(T0, 7))).toBe(true);
    expect(occursOn(appt({ day: 2 }), T0)).toBe(false);
    const twice = appt({ rep: 'twice', days: [1, 4] });
    expect([0, 1, 2, 3, 4, 5, 6].filter((i) => occursOn(twice, addDays(T0, i)))).toEqual([0, 3]);
    const bi = appt({ rep: 'biweekly', date: T0 });
    expect([0, 7, 14, 21, 28].map((i) => occursOn(bi, addDays(T0, i)))).toEqual([true, false, true, false, true]);
    const mo = appt({ rep: 'monthly', date: '2026-01-31', from: '2026-01-01' });
    expect(occursOn(mo, '2026-02-28')).toBe(true); // shorter month: its last day
    expect(occursOn(mo, '2026-03-31')).toBe(true);
    expect(occursOn(mo, '2026-03-30')).toBe(false);
    const once = appt({ rep: 'once', date: addDays(T0, 3) });
    expect(occursOn(once, addDays(T0, 3))).toBe(true);
    expect(occursOn(once, addDays(T0, 10))).toBe(false);
    expect(repeatLabel(twice)).toBe('Mon and Thu');
    expect(repeatLabel(mo)).toBe('Monthly on the 31st');
  });

  it('never shows before it was added', () => {
    expect(occursOn(appt({ from: addDays(T0, 1) }), T0)).toBe(false);
  });

  it('"I went" keeps the day; "moved or cancelled" counts as handled but not attendance; "I didn\'t go" does not', () => {
    let s = fresh();
    s.plan.ther = [appt({})];
    s = checkIn(s, T0, pools).state;
    expect(due(s, T0)[0]).toMatchObject({ key: 'a1', appt: true });
    expect(dayKept(s, T0)).toBe(false);
    const missed = answerAppointment(s, T0, 'a1', 'missed', T0, pools).state;
    expect(dayKept(missed, T0)).toBe(false);
    const moved = answerAppointment(s, T0, 'a1', 'moved', T0, pools).state;
    expect(dayKept(moved, T0)).toBe(true);
    expect(attendance(moved, T0, T0)).toEqual({ due: 0, went: 0, missed: 0 });
    const went = answerAppointment(s, T0, 'a1', 'went', T0, pools).state;
    expect(went.kept[T0]).toBe(true);
    expect(attendance(went, T0, T0)).toEqual({ due: 1, went: 1, missed: 0 });
    expect(weekStats(went, weekStart(went, T0), T0).ther).toEqual([1, 1]);
    expect(weekStats(moved, weekStart(moved, T0), T0).ther).toEqual([0, 0]);
  });

  it('asks about yesterday\'s appointments nobody answered', () => {
    const s = fresh(40, addDays(T0, -7));
    s.plan.ther = [appt({ from: addDays(T0, -7) })];
    expect(unanswered(s, addDays(T0, 1)).map((x) => x.date)).toEqual([T0]);
    const a = answerAppointment(s, T0, 'a1', 'went', addDays(T0, 1), pools).state;
    expect(unanswered(a, addDays(T0, 1))).toEqual([]);
  });

  it('a missed appointment is a warning sign, and the weekly summary can include appointments', () => {
    let s = fresh(40, addDays(T0, -14));
    s.plan.ther = [appt({ from: addDays(T0, -14) })];
    s.warn.signs = ['appts'];
    s = answerAppointment(s, T0, 'a1', 'missed', addDays(T0, 2), pools).state;
    expect(activeSigns(s, addDays(T0, 2)).map((x) => x.k)).toEqual(['appts']);
    const w = answerAppointment(s, T0, 'a1', 'went', addDays(T0, 2), pools).state;
    expect(weekNumbers(w, addDays(T0, 6), addDays(T0, 6)).appts).toEqual({ due: 1, went: 1 });
    expect(summaryText(w, addDays(T0, 6), addDays(T0, 6), ['appts'])).toContain('went to 1 of 1 appointment');
  });

  it('treatment programs see only treatment appointments, never probation or court', () => {
    let s = fresh();
    s.plan.ther = [appt({}), appt({ id: 'p1', k: 'Probation or parole', n: 'PO check-in' })];
    s = answerAppointment(s, T0, 'a1', 'went', T0, pools).state;
    s = answerAppointment(s, T0, 'p1', 'missed', T0, pools).state;
    const row = memberDay(s, T0, addDays(T0, -5));
    expect(row).toMatchObject({ appts_due: 1, appts_went: 1 });
    expect(JSON.stringify(row)).not.toContain('PO');
  });

  it('two phones: an answer on either one survives the merge', () => {
    const s = fresh();
    s.plan.ther = [appt({})];
    const a = answerAppointment(s, T0, 'a1', 'went', T0, pools).state;
    const b = { ...s, updatedAt: new Date(Date.now() + 1000).toISOString() };
    expect(mergeStates(a, b).plog[T0].a1).toBe(1);
  });
});

describe('recovery capital (BARC-10)', () => {
  it('scores 10 to 60, draws the house, and turns the weakest answers into missions', () => {
    const c = { at: T0, a: [6, 5, 2, 4, 1, 4, 3, 6, 5, 5] };
    expect(total(c)).toBe(41);
    expect(parts(c).foundation).toBe(30); // energy 2, living space 3
    expect(missions(c).map((m) => m.item)).toEqual([4, 2, 6]); // support 1, energy 2, living space 3
    expect(missions({ at: T0, a: Array(10).fill(5) })).toEqual([]);
  });

  it('is due first thing, then every four weeks, never on a return-to-use day', () => {
    let s = fresh();
    expect(capitalDue(s, T0)).toBe(true);
    s = saveCapital(s, Array(10).fill(4), T0);
    expect(capitalDue(s, addDays(T0, 27))).toBe(false);
    expect(capitalDue(s, addDays(T0, 28))).toBe(true);
    s.days[addDays(T0, 28)] = { lapse: true };
    expect(capitalDue(s, addDays(T0, 28))).toBe(false);
  });

  it('checks from two phones are all kept', () => {
    const s = fresh();
    const a = saveCapital(s, Array(10).fill(3), T0);
    const b = saveCapital({ ...s, updatedAt: '2030-01-01T00:00:00Z' }, Array(10).fill(5), addDays(T0, 30));
    expect(mergeStates(a, b).rc.map((x) => x.at)).toEqual([T0, addDays(T0, 30)]);
  });
});

describe('plan needs follow the sober date, not the day someone started using Year One', () => {
  it('someone who joins at day 60 after a residential stay gets a day-60 plan', () => {
    const s = fresh(59);
    const r = planNeeds(s, T0);
    expect(r.ds).toBe(60);
    expect(r.stage).toBe('build');
    expect(r.needs.find((n) => n.k === 'meetings')?.set).toBe(7);
    expect(r.needs.find((n) => n.k === 'aftercare')?.title).toBe('Aftercare every week');
    expect(r.needs.some((n) => n.k === 'svc')).toBe(true);
  });

  it('stages', () => {
    expect([1, 14, 15, 90, 91, 180, 181, 400].map(stageFor)).toEqual(['landing', 'landing', 'build', 'build', 'prove', 'prove', 'own', 'own']);
  });

  it('checks the plan the person has', () => {
    const s = fresh(5);
    s.plan.meet = { ...s.plan.meet, target: 7, home: 'Tuesday Night Group' };
    s.plan.ther = [appt({})];
    const r = planNeeds(s, T0);
    expect(r.needs.find((n) => n.k === 'meetings')?.met).toBe(true);
    expect(r.needs.find((n) => n.k === 'home')?.met).toBe(true);
    expect(r.needs.find((n) => n.k === 'aftercare')?.met).toBe(true);
    expect(r.needs.find((n) => n.k === 'seven')?.met).toBe(false);
  });

  it('near discharge from a program: the first appointment within 7 days', () => {
    const s = fresh(30);
    const discharged = addDays(T0, 2);
    expect(planNeeds(s, T0, { discharged }).needs[0]).toMatchObject({ k: 'first', met: false });
    s.plan.ther = [appt({ rep: 'once', date: addDays(T0, 6) })];
    expect(planNeeds(s, T0, { discharged }).needs[0]).toMatchObject({ k: 'first', met: true });
    expect(planNeeds(s, addDays(T0, 30), { discharged }).needs.some((n) => n.k === 'first')).toBe(false);
  });

  it('"Not for me" skips a need for this stage only', () => {
    const s = fresh(5);
    s.skip = { home: 'landing' };
    expect(planNeeds(s, T0).needs.find((n) => n.k === 'home')).toMatchObject({ met: true, skipped: true });
    expect(planNeeds(s, addDays(T0, 20)).needs.find((n) => n.k === 'home')?.met).toBe(false);
  });
});

describe('sleep, worked out on the phone', () => {
  const at = (date: string, h: number) => parse(date).getTime() + h * 3600e3;
  it('counts overlapping records once, and gives each night to the day the person woke up', () => {
    expect(mergeIntervals([{ start: 0, end: 10 }, { start: 5, end: 20 }, { start: 30, end: 40 }])).toEqual([{ start: 0, end: 20 }, { start: 30, end: 40 }]);
    const nights = nightsFrom([
      { start: at(T0, -1.5), end: at(T0, 6.5) }, // 10:30 pm to 6:30 am
      { start: at(T0, -1), end: at(T0, 5) }, // the watch, overlapping
      { start: at(T0, 14), end: at(T0, 15) }, // an afternoon nap: belongs to the next day
    ]);
    expect(nights).toEqual([{ date: T0, mins: 480 }, { date: addDays(T0, 1), mins: 60 }]);
  });

  it('flags short sleep against the person\'s own usual, and long sleep', () => {
    const usual = Array.from({ length: 20 }, (_, i) => ({ date: addDays(T0, -(i + 3)), mins: 480 }));
    expect(sleepSign([...usual, { date: addDays(T0, -1), mins: 470 }, { date: T0, mins: 460 }], T0)).toBeNull();
    expect(sleepSign([...usual, { date: addDays(T0, -1), mins: 370 }, { date: T0, mins: 380 }], T0)?.why).toContain('usual 8h 00m');
    expect(sleepSign([{ date: addDays(T0, -1), mins: 700 }, { date: T0, mins: 720 }], T0)?.why).toContain('Over 11 hours');
    expect(sleepSign([{ date: T0, mins: 200 }], T0)).toBeNull(); // one night isn't a pattern
  });

  it('becomes a warning sign only for people who chose it', () => {
    const s = fresh();
    const nights = [{ date: addDays(T0, -1), mins: 250 }, { date: T0, mins: 260 }];
    expect(activeSigns(s, T0, Date.now(), nights)).toEqual([]);
    s.warn.signs = ['sleep'];
    expect(activeSigns(s, T0, Date.now(), nights)[0].k).toBe('sleep');
  });
});

import { endAppointment, saveAppointment } from '../plan';
import { update } from '../state';

describe('audit fixes: appointments never rewrite the past', () => {
  const withHistory = () => {
    let s = fresh(40, addDays(T0, -14));
    s.plan.ther = [appt({ from: addDays(T0, -14) })];
    s = answerAppointment(s, addDays(T0, -7), 'a1', 'went', T0, pools).state; // last Monday
    return s;
  };

  it('removing one with answers ends it: last week\'s answer and attendance stay', () => {
    const s = update(withHistory(), (x) => endAppointment(x, 'a1', T0));
    expect(s.plan.ther[0].until).toBe(addDays(T0, -1));
    expect(occursOn(s.plan.ther[0], T0)).toBe(false);
    expect(attendance(s, addDays(T0, -7), addDays(T0, -7))).toEqual({ due: 1, went: 1, missed: 0 });
    expect(memberDay(s, addDays(T0, -7), addDays(T0, -30))).toMatchObject({ appts_due: 1, appts_went: 1 });
  });

  it('removing one never answered deletes it', () => {
    const s = fresh();
    s.plan.ther = [appt({})];
    expect(update(s, (x) => endAppointment(x, 'a1', T0)).plan.ther).toEqual([]);
  });

  it('removing one answered today keeps today', () => {
    let s = withHistory();
    s = answerAppointment(s, T0, 'a1', 'went', T0, pools).state;
    s = update(s, (x) => endAppointment(x, 'a1', T0));
    expect(s.plan.ther[0].until).toBe(T0);
    expect(due(s, T0).some((d) => d.key === 'a1')).toBe(true);
  });

  it('a new schedule starts a new appointment; the old days keep their history', () => {
    const s0 = withHistory();
    const moved: Therapy = { ...s0.plan.ther[0], day: 3 }; // Mondays -> Wednesdays
    const s = update(s0, (x) => saveAppointment(x, moved, T0, s0.plan.ther[0]));
    expect(s.plan.ther).toHaveLength(2);
    expect(occursOn(s.plan.ther[0], addDays(T0, -7))).toBe(true); // last Monday still there
    expect(occursOn(s.plan.ther[1], addDays(T0, 2))).toBe(true); // this Wednesday
    expect(occursOn(s.plan.ther[1], addDays(T0, -5))).toBe(false); // not last Wednesday
    expect(attendance(s, addDays(T0, -7), addDays(T0, -1))).toEqual({ due: 1, went: 1, missed: 0 });
  });

  it('a new name or time is just an edit', () => {
    const s0 = withHistory();
    const s = update(s0, (x) => saveAppointment(x, { ...s0.plan.ther[0], n: 'Therapy with Dr. B', time: '6:00 pm' }, T0, s0.plan.ther[0]));
    expect(s.plan.ther).toHaveLength(1);
    expect(s.plan.ther[0]).toMatchObject({ id: 'a1', n: 'Therapy with Dr. B' });
  });

  it('ended appointments don\'t satisfy plan needs', () => {
    const s = update(withHistory(), (x) => endAppointment(x, 'a1', T0));
    expect(planNeeds(s, T0).needs.find((n) => n.k === 'aftercare')?.met).toBe(false);
  });

  it('"Not for me" undone on one phone stays undone after a merge', () => {
    const s = fresh();
    const a = { ...s, skip: { home: 'build' }, updatedAt: '2026-01-01T00:00:00Z' };
    const b = { ...s, skip: {}, updatedAt: '2026-02-01T00:00:00Z' };
    expect(mergeStates(a, b).skip).toEqual({});
  });
});
