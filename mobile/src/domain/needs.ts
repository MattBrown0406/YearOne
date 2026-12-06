import { addDays, diffDays, type DateStr } from './dates';
import { current, isTreatment, occursOn } from './plan';
import { daysSoberOn } from './state';
import type { AppState } from './types';

/**
 * What a recovery plan needs, based on how long the person has been sober (their sober date, not the day they
 * started using Year One: someone who joins at day 60 after a long residential stay needs a day-60 plan, not a
 * day-1 plan). Each need is checked against the plan they actually have, so the builder shows what's in place and
 * what's missing, with one tap to add it.
 */
export type Stage = 'landing' | 'build' | 'prove' | 'own';
export const STAGES: Record<Stage, { n: string; range: string; x: string }> = {
  landing: { n: 'Landing', range: 'Days 1 to 14', x: 'The first two weeks. Keep every day simple and planned: meetings, people, sleep, food, and your first appointments.' },
  build: { n: 'Build', range: 'Days 15 to 90', x: 'Building the habits that hold: meetings most days, people you call, and aftercare every week.' },
  prove: { n: 'Prove', range: 'Days 91 to 180', x: 'Keep the structure that got you here, and add service and real life.' },
  own: { n: 'Own', range: 'Days 181 to 365', x: 'Lighter structure, deeper roots: your home group, your people, giving back.' },
};
export const stageFor = (ds: number): Stage => (ds <= 14 ? 'landing' : ds <= 90 ? 'build' : ds <= 180 ? 'prove' : 'own');

/** Where a need's button goes. */
export type NeedGo = 'seven' | 'meetings' | 'home' | 'appt' | 'med' | 'svc' | 'contract' | 'signs' | 'storms' | 'capital' | 'naloxone';
export type Need = { k: string; title: string; why: string; met: boolean; skipped: boolean; go: NeedGo; cta: string; set?: number };

const MENTOR = /sponsor|mentor|coach|peer|counsel|therapist|guide/i;

/** Meetings a week to aim for, by stage. Twelve-step paths aim higher early on (the "90 in 90" tradition). */
export function meetingsFor(stage: Stage, path: string): number {
  const twelve = path === '12step';
  return stage === 'landing' || stage === 'build' ? (twelve ? 7 : 5) : stage === 'prove' ? (twelve ? 4 : 3) : (twelve ? 3 : 2);
}

export function planNeeds(s: AppState, today: DateStr, opts: { discharged?: DateStr | null } = {}): { stage: Stage; ds: number; needs: Need[] } {
  const ds = daysSoberOn(s, today);
  const stage = stageFor(Math.max(1, ds));
  const P = s.plan;
  const treat = P.ther.filter((x) => isTreatment(x) && current(x));
  const weekly = treat.some((x) => ['weekly', 'twice', undefined].includes(x.rep));
  const recurring = treat.some((x) => x.rep !== 'once');
  const meet = meetingsFor(stage, s.profile.path);
  const out: Need[] = [];
  const add = (n: Omit<Need, 'skipped'>) => {
    const skipped = s.skip[n.k] === stage;
    out.push({ ...n, skipped, met: n.met || skipped });
  };

  // Leaving treatment: the first appointment within 7 days is the single most protective step.
  if (opts.discharged) {
    const g = diffDays(opts.discharged, today);
    if (g >= -30 && g <= 14) {
      let first = false;
      for (let i = 0; i <= 7 && !first; i++) first = P.ther.filter(isTreatment).some((x) => occursOn({ ...x, from: undefined }, addDays(opts.discharged as DateStr, i)));
      add({ k: 'first', title: 'First aftercare appointment within 7 days of leaving treatment', why: 'The days right after discharge are the riskiest. Book it before you leave: therapy, IOP, a prescriber or a counselor.', met: first, go: 'appt', cta: 'Add it' });
    }
  }
  add({ k: 'seven', title: 'Three people you can call', why: 'Practise calling on good days so it\'s easy on a hard one.', met: s.seven.length >= 3, go: 'seven', cta: 'Add people' });
  add({ k: 'mentor', title: 'A sponsor, mentor or recovery coach', why: 'Someone further along who knows your story. Add them to your Seven as "sponsor", "mentor" or "coach".', met: s.seven.some((p) => MENTOR.test(p.r)), go: 'seven', cta: 'Add them' });
  add({ k: 'meetings', title: `${meet} meetings a week`, why: stage === 'landing' || stage === 'build' ? 'Early on, a meeting most days builds the habit and the people.' : 'Fewer than early on, but steady.', met: P.meet.target >= meet, go: 'meetings', cta: `Set ${meet} a week`, set: meet });
  add({ k: 'home', title: 'A home group', why: 'The same meeting every week, so people notice when you\'re there and when you\'re not.', met: !!P.meet.home, go: 'home', cta: 'Add it' });
  if (stage === 'landing' || stage === 'build') add({ k: 'aftercare', title: 'Aftercare every week', why: 'Therapy, counseling, IOP or a prescriber, on your calendar every week, with "Did you go?" after each one.', met: weekly, go: 'appt', cta: 'Add an appointment' });
  else add({ k: 'aftercare', title: 'A regular check-in with a counselor or prescriber', why: 'Even when things are going well: every week or two, or monthly.', met: recurring, go: 'appt', cta: 'Add an appointment' });
  if (s.profile.meds) add({ k: 'meds', title: 'Your medication, with reminders', why: 'Taken as prescribed, medication is recovery. Year One reminds you and warns you before refills.', met: P.meds.length > 0, go: 'med', cta: 'Add medication' });
  if (stage !== 'landing') add({ k: 'svc', title: 'A weekly commitment', why: 'Service at your home group or a volunteer shift. It gets you out of the house and around people.', met: P.svc.length > 0, go: 'svc', cta: 'Find one' });
  add({ k: 'contract', title: 'Your Contract: who you call if you use', why: 'Written on a clear day, so the plan is already made if a hard day comes.', met: !!s.contract.call, go: 'contract', cta: 'Write it' });
  add({ k: 'signs', title: 'Your warning signs', why: 'The things that came before using for you. Year One watches the ones it can see.', met: s.warn.signs.length >= 2, go: 'signs', cta: 'Choose them' });
  add({ k: 'storms', title: 'Hard dates you can see coming', why: 'Birthdays, holidays, paydays, court dates. A plan opens two weeks ahead.', met: s.storms.length > 0, go: 'storms', cta: 'Add a date' });
  add({ k: 'capital', title: 'Your recovery capital check', why: 'Ten questions, about two minutes, once a month. It shows what\'s holding you up and what to build next.', met: s.rc.some((c) => diffDays(c.at, today) < 35), go: 'capital', cta: 'Take it' });
  add({ k: 'naloxone', title: 'Naloxone (Narcan) at home', why: 'Tolerance drops fast. Naloxone reverses an opioid overdose, and it\'s free in many places.', met: s.profile.naloxone === 'yes' || s.profile.naloxone === 'skip', go: 'naloxone', cta: 'Find it' });
  return { stage, ds, needs: out };
}

export const needsLeft = (n: Need[]) => n.filter((x) => !x.met).length;
