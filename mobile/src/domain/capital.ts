import { addDays, diffDays, type DateStr } from './dates';
import type { AppState, CapitalCheck } from './types';

/**
 * Recovery capital: the strengths a person can draw on to stay in recovery (a home, health, people, purpose,
 * the ability to handle life's business). Measured with the BARC-10, the Brief Assessment of Recovery Capital
 * (Vilsaint et al., Drug and Alcohol Dependence, 2017): ten statements, each answered from 1 (strongly disagree)
 * to 6 (strongly agree), for a total from 10 to 60. Asked about once a month. Only the total is ever shared, and
 * only with a treatment program the person joined.
 */
export const ITEMS = [
  'There are more important things to me in life than using substances.',
  'In general I am happy with my life.',
  'I have enough energy to complete the tasks I set myself.',
  'I am proud of the community I live in and feel a part of it.',
  'I get lots of support from friends.',
  'I regard my life as challenging and fulfilling without the need for using drugs or alcohol.',
  'My living space has helped to drive my recovery journey.',
  'I take full responsibility for my actions.',
  'I am happy dealing with a range of professional people.',
  'I am making good progress on my recovery journey.',
];

export const SCALE: [number, string][] = [[1, 'Strongly disagree'], [2, 'Disagree'], [3, 'Somewhat disagree'], [4, 'Somewhat agree'], [5, 'Agree'], [6, 'Strongly agree']];

/** Days between checks. */
export const EVERY = 28;

export const total = (c: CapitalCheck) => c.a.reduce((t, v) => t + v, 0);

/**
 * The house the score is drawn as: home and health are the foundation, handling life's business the walls,
 * people and purpose the roof. Item numbers are 0-based.
 */
export const PARTS: { k: 'foundation' | 'walls' | 'roof'; label: string; sub: string; items: number[] }[] = [
  { k: 'roof', label: 'People and purpose', sub: 'Support, community, meaning, progress', items: [0, 1, 3, 4, 9] },
  { k: 'walls', label: 'Handling life', sub: 'Responsibility, dealing with professionals, a full life', items: [5, 7, 8] },
  { k: 'foundation', label: 'Home and health', sub: 'Your living space and your energy', items: [2, 6] },
];

/** Each part's strength, 0–100. */
export function parts(c: CapitalCheck): Record<'foundation' | 'walls' | 'roof', number> {
  const out = { foundation: 0, walls: 0, roof: 0 };
  PARTS.forEach((p) => {
    const sum = p.items.reduce((t, i) => t + (c.a[i] || 1), 0);
    out[p.k] = Math.round(((sum - p.items.length) / (p.items.length * 5)) * 100);
  });
  return out;
}

/** What opens when the person taps a mission's button. */
export type MissionGo = 'exp' | 'svc' | 'home' | 'seven' | 'appt' | 'storms' | 'review' | 'sleep' | null;
export type Mission = { item: number; title: string; x: string; go: MissionGo; cta: string };

const MISSIONS: Omit<Mission, 'item'>[] = [
  { title: 'Name what matters more', x: 'Write down three things in your life that matter more to you than using.', go: 'exp', cta: 'Write them' },
  { title: 'Plan something good', x: 'Put one thing on this week\'s plan just because you enjoy it: a walk, a game, a meal with someone.', go: 'svc', cta: 'Add it to my plan' },
  { title: 'Refill the tank', x: 'Pick a bedtime and keep it this week, and eat three times a day. Energy comes back with routine.', go: 'sleep', cta: 'Set my reminders' },
  { title: 'Find your people nearby', x: 'Join something that meets every week near you: a home group, a class, a team or a volunteer crew.', go: 'home', cta: 'Add a home group' },
  { title: 'Let people in', x: 'Add someone to your Seven, and call one of them every day this week.', go: 'seven', cta: 'Open my Seven' },
  { title: 'Take on a commitment', x: 'Service at a meeting or a volunteer shift. A life that asks something of you is easier to stay sober in.', go: 'svc', cta: 'Find a commitment' },
  { title: 'Make your space safer', x: 'Clear out anything left from using, and make one corner yours. If home isn\'t safe for your recovery, ask your counselor about sober living.', go: null, cta: '' },
  { title: 'Take one thing on', x: 'Pick one thing you\'ve put off, a bill, a court date, an apology, and take the first step this week. Write it on your hard dates if it has a date.', go: 'storms', cta: 'Add a date' },
  { title: 'Book the appointment', x: 'The one you\'ve been putting off: a doctor, a counselor, a case manager, the DMV. Put it on your calendar.', go: 'appt', cta: 'Add an appointment' },
  { title: 'Look how far you\'ve come', x: 'Look back at your weeks, then write one goal for next week.', go: 'review', cta: 'Review my week' },
];

/** Missions for the weakest answers (3 or under), weakest first, at most three. */
export function missions(c: CapitalCheck, max = 3): Mission[] {
  return c.a
    .map((v, i) => ({ v, i }))
    .filter(({ v }) => v <= 3)
    .sort((a, b) => a.v - b.v || a.i - b.i)
    .slice(0, max)
    .map(({ i }) => ({ item: i, ...MISSIONS[i] }));
}

export const latest = (s: AppState): CapitalCheck | null => (s.rc.length ? s.rc[s.rc.length - 1] : null);

/** Is a check due today? The first one any time; then every four weeks. Never on a return-to-use day. */
export function capitalDue(s: AppState, today: DateStr): boolean {
  if (s.days[today]?.lapse) return false;
  const l = latest(s);
  return !l || diffDays(l.at, today) >= EVERY;
}

export const nextCheck = (s: AppState): DateStr | null => { const l = latest(s); return l ? addDays(l.at, EVERY) : null; };

/** Change since the first check (null with fewer than two). */
export function change(s: AppState): number | null {
  if (s.rc.length < 2) return null;
  return total(s.rc[s.rc.length - 1]) - total(s.rc[0]);
}

// ---------------------------------------------------------------------------------------------------------------
// Life outcomes (people in a treatment program who agreed to share them). Each answer can be "Prefer not to say".

export const LIFE_Q: { k: 'housing' | 'work' | 'er' | 'legal' | 'readmit'; q: string; options: [string, string][] }[] = [
  { k: 'housing', q: 'Where are you living right now?', options: [['own', 'My own place, or with family, and it\'s stable'], ['sober', 'Sober living or a recovery residence'], ['unstable', 'Staying with others, or somewhere temporary'], ['none', 'No stable place to live'], ['facility', 'In treatment or another facility'], ['', 'Prefer not to say']] },
  { k: 'work', q: 'Are you working or in school?', options: [['ft', 'Working full time'], ['pt', 'Working part time'], ['school', 'In school or training'], ['looking', 'Looking for work'], ['not', 'Not working right now'], ['unable', 'Unable to work'], ['retired', 'Retired'], ['', 'Prefer not to say']] },
  { k: 'er', q: 'In the last 30 days, did you go to an emergency room or stay in a hospital?', options: [['no', 'No'], ['yes', 'Yes'], ['', 'Prefer not to say']] },
  { k: 'legal', q: 'In the last 30 days, were you arrested or in trouble with the law?', options: [['no', 'No'], ['yes', 'Yes'], ['', 'Prefer not to say']] },
  { k: 'readmit', q: 'In the last 30 days, were you admitted to detox, residential or inpatient treatment?', options: [['no', 'No'], ['yes', 'Yes'], ['', 'Prefer not to say']] },
];

/** Life questions are due with the monthly check (the same 28 days). */
export function lifeDue(s: AppState, today: DateStr): boolean {
  const l = s.life.length ? s.life[s.life.length - 1] : null;
  return !l || diffDays(l.at, today) >= EVERY;
}
