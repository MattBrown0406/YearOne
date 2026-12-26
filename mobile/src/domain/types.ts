import type { DateStr } from './dates';

export type RecoveryPath = '12step' | 'celebrate' | 'dharma' | 'smart' | 'lifering' | 'wfs' | 'wellbriety' | 'faith' | 'other';
export type Tone = 'warm' | 'direct' | 'light';
export type Tier = 's' | 'm' | 'b';

export type Profile = {
  name: string;
  region: string;
  path: RecoveryPath;
  meds: boolean;
  matters: string[];
  kid: string;
  pet: string;
  why: string;
  tone: Tone;
  /** Postcards come from the person's own people too (otherwise only the library and community). */
  people: boolean;
  /** Has naloxone at home: '' (not asked yet), yes, no, unsure, or skip (prefer not to say). */
  naloxone: '' | 'yes' | 'no' | 'unsure' | 'skip';
};

export type DayRecord = { in?: boolean; lapse?: boolean };

/**
 * How an appointment repeats. weekly: on `day`. twice: on both `days` each week. biweekly: every other week from
 * `date`. monthly: the same day of the month as `date` (the last day, in shorter months). once: just on `date`.
 */
export type Repeat = 'once' | 'weekly' | 'twice' | 'biweekly' | 'monthly';
/**
 * A session or appointment: therapy, IOP, psychiatry, probation… (`rep` missing means weekly, from older versions).
 * `until`: the last day it applies. Removing one, or changing when it happens, ends it rather than deleting it, so
 * past answers, weekly scores and what a program was sent never change after the fact.
 */
export type Therapy = { id: string; n: string; k: string; day: number; time: string; from?: DateStr; rep?: Repeat; days?: number[]; date?: DateStr; w?: string; until?: DateStr };
export type Med = { id: string; n: string; times: string[]; refill: DateStr; from?: DateStr };
export type Service = { id: string; n: string; w: string; day: number; time: string; c: string; from?: DateStr };

export type Plan = {
  meet: { target: number; home: string; hday: number; htime: string };
  inTarget: number;
  ther: Therapy[];
  meds: Med[];
  svc: Service[];
};

/**
 * Written by the person on a clear day. `signed` is the day it was first signed.
 * `warn`: the person in the Seven (id) to text when warning signs stack up ('' = tell only me).
 * `sum`: a weekly summary: "<person id>|<field>,<field>…" ('' = none). See domain/weekly.ts.
 */
export type Contract = { call: string; stepUp: string; witness: string; warn: string; sum: string; signed: DateStr | null };
export type ContractKey = 'call' | 'stepUp' | 'witness' | 'warn' | 'sum';
/** A Contract change waiting out its 72 hours. `at` is when it takes effect (ISO timestamp). */
export type Pending = { v: string; label: string; at: string };

/** `loc`: the person says they share their phone's location with this person (through Find My or Google Maps). */
export type Person = { id: string; n: string; r: string; phone: string; last: DateStr | null; loc?: boolean };
/** One time through Not Alone: how strong the obsessive thoughts were at the start (b) and the end (a), 0–10. */
export type Ride = { at: string; b: number | null; a: number | null };
/** A weekly review. `w` is the Sunday the week ends on. */
export type Review = { w: DateStr; at: string; win: string; hard: string; ahead: string; next: string };
/** A recovery capital check (the BARC-10): ten answers from 1 (strongly disagree) to 6 (strongly agree). */
export type CapitalCheck = { at: DateStr; a: number[] };
/**
 * Life outcomes, asked monthly of people in a treatment program (consent version 3). '' = prefer not to say.
 * housing: own, sober (sober living), unstable, none, facility. work: ft, pt, school, looking, not, unable, retired.
 * er, legal, readmit: yes or no, in the last 30 days.
 */
export type LifeCheck = { at: DateStr; housing: string; work: string; er: string; legal: string; readmit: string };
/** One line of "What my experience shows me". */
export type ExpItem = { id: string; x: string };
export type Storm = { id: string; n: string; date: DateStr; p: string };
export type SelfLetter = { id: string; d: number; f: string; w: number; x: string };
export type JournalEntry = { date: DateStr; day: number; x: string };
/** A Pass it on note this person sent. `m` is the Pass it on day it answered (null when sent from Write it out). */
export type SentNote = { id: string; m: number | null; run: DateStr; x: string; n: string; g: string; d: number; date: DateStr };
/** A ladder rung: something the person (and, if they choose, their family) agreed to unlock at a day count. */
export type Rung = { id: string; d: number; x: string };

/** A postcard that was drawn and shown. */
export type Drawn = {
  id: string;
  src: 'y' | 'p' | 'c';
  date: DateStr;
  t: Tier;
  f: string;
  r?: string;
  x: string;
  why?: string[];
  audioPath?: string | null;
  duration?: number | null;
};

export type NotifPrefs = {
  on: boolean;
  discreet: boolean;
  morning: string;
  evening: string;
  quietStart: string;
  quietEnd: string;
  k: Record<'morning' | 'evening' | 'meds' | 'meetings' | 'milestones' | 'storms' | 'arrivals' | 'quiet' | 'review' | 'alumni', boolean>;
};

export type AppState = {
  v: 1;
  startDate: DateStr;
  soberDate: DateStr;
  profile: Profile;
  days: Record<DateStr, DayRecord>;
  kept: Record<DateStr, true>;
  level: number;
  prior: number;
  run: number;
  cel: Record<string, true>;
  medals: { m: number; date: DateStr }[];
  beat: number;
  runs: { start: DateStr; len: number }[];
  plan: Plan;
  plog: Record<DateStr, Record<string, number>>;
  wkScores: Record<DateStr, number>;
  keptWeeks: number;
  wkEval: DateStr | null;
  contract: Contract;
  pend: Partial<Record<ContractKey, Pending>>;
  seven: Person[];
  storms: Storm[];
  selfLetters: SelfLetter[];
  opened: Record<string, number>;
  journal: JournalEntry[];
  draws: Drawn[];
  heard: Record<string, true>;
  cards: number;
  msSeen: Record<string, true>;
  ridden: number;
  rides: Ride[];
  /** What my experience shows me: what using cost (cost) and what staying sober has given (gain). */
  exp: { cost: ExpItem[]; gain: ExpItem[] };
  /** The fellowship the online meeting finder looks in first (aa, na, smart…), once chosen. */
  meetPref: string;
  /**
   * Personal warning signs, picked by the person. Watched only on this phone. `self`: signs only the person can
   * see, as they reported them on a date. `snooze`: no warning card until after this date. `told`: the last day
   * the person texted their Contract person about it.
   */
  warn: { signs: string[]; self: Record<DateStr, string[]>; snooze: DateStr | null; told: DateStr | null };
  reviews: Review[];
  /** Recovery capital checks, oldest first. */
  rc: CapitalCheck[];
  /** Life outcomes checks (program members only), oldest first. */
  life: LifeCheck[];
  /** Ids of plan needs the person chose to skip ("Not for me"), with the stage they skipped them in. */
  skip: Record<string, string>;
  /**
   * When each Contract term (or its waiting change) last changed, as an ISO time. Two phones merge each term from
   * the copy that changed it last, so an old copy can never undo a newer, stricter term.
   */
  cat: Partial<Record<ContractKey, string>>;
  /**
   * When each part the person edits as a whole last changed, as an ISO time: plan, profile, notif, meetPref, warnSigns,
   * warnSnooze, skip, sober (the sober date), and plog:<date>:<item> for each answer or tick. Two phones merge each
   * part from the copy that changed it last. Set by stampSections (sync.ts) whenever the app saves a change.
   */
  sat: Record<string, string>;
  /** Ids of things the person removed (people, hard dates, rungs, letters, experience lines), so a merge with an older copy doesn't bring them back. */
  gone: Record<string, string>;
  rideDraws: { date: DateStr | null; n: number };
  callDraw: DateStr | null;
  svcDraw: DateStr | null;
  sent: SentNote[];
  rungs: Rung[];
  /** Rungs earned at some point, by id: they come back two weeks into a new run. */
  earned: Record<string, true>;
  notifyTesting: boolean;
  notif: NotifPrefs;
  updatedAt: string;
};
