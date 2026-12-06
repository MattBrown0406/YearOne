import { Platform } from 'react-native';
import type { RecoveryPath } from '../domain/types';
import { supabase } from './supabase';

/**
 * The online meeting finder. Two fellowships publish meeting times an app can read:
 *  - AA: the Online Intergroup of A.A.'s directory (Code4Recovery's central query). It turns away cloud servers,
 *    so the phone asks it directly. In the web app, or if it doesn't answer, we open the Intergroup's own list,
 *    which shows meetings starting in the next hour.
 *  - NA: Virtual NA, read through our `meetings-soon` function (it works out each meeting's time zone).
 * The others publish no machine-readable list, so we open their official online meeting finder.
 */
export type FellowshipKey = 'aa' | 'na' | 'ca' | 'smart' | 'dharma' | 'lifering' | 'cr' | 'wfs';
export type Fellowship = { key: FellowshipKey; name: string; short: string; url: string; live: boolean };

export const FELLOWSHIPS: Fellowship[] = [
  { key: 'aa', name: 'Alcoholics Anonymous (AA)', short: 'AA', url: 'https://aa-intergroup.org/meetings/', live: true },
  { key: 'na', name: 'Narcotics Anonymous (NA)', short: 'NA', url: 'https://virtual-na.org/meetings/', live: true },
  { key: 'ca', name: 'Cocaine Anonymous (CA)', short: 'CA', url: 'https://ca-online.org/', live: false },
  { key: 'smart', name: 'SMART Recovery', short: 'SMART Recovery', url: 'https://meetings.smartrecovery.org/', live: false },
  { key: 'dharma', name: 'Recovery Dharma', short: 'Recovery Dharma', url: 'https://recoverydharma.org/meetings/', live: false },
  { key: 'lifering', name: 'LifeRing Secular Recovery', short: 'LifeRing', url: 'https://lifering.org/online-meetings/', live: false },
  { key: 'cr', name: 'Celebrate Recovery', short: 'Celebrate Recovery', url: 'https://www.celebraterecovery.com/', live: false },
  { key: 'wfs', name: 'Women for Sobriety', short: 'Women for Sobriety', url: 'https://womenforsobriety.org/', live: false },
];

export const fellowship = (k: string) => FELLOWSHIPS.find((f) => f.key === k) || null;

/** The fellowship to look in first, from the recovery path chosen at onboarding. 12-step paths ask (AA, NA or CA). */
export function fellowshipFor(path: RecoveryPath): FellowshipKey | null {
  return ({ smart: 'smart', dharma: 'dharma', lifering: 'lifering', wfs: 'wfs', celebrate: 'cr' } as Partial<Record<RecoveryPath, FellowshipKey>>)[path] ?? null;
}

export type MeetingSoon = { name: string; start: string; minutes: number; url: string; phone: string; notes: string };
export type FindResult =
  | { kind: 'list'; meetings: MeetingSoon[]; source: string }
  | { kind: 'none'; source: string }
  /** No live times for this fellowship (or the directory didn't answer): open its own list instead. */
  | { kind: 'link'; reason: 'no-feed' | 'unreachable' };

const AA_CQ = 'https://central-query.apps.code4recovery.org/api/v1/meetings';
const clean = (v: unknown, max = 300) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

async function withTimeout<T>(p: (signal: AbortSignal) => Promise<T>, ms: number): Promise<T> {
  const c = new AbortController();
  const t = setTimeout(() => c.abort(), ms);
  try { return await p(c.signal); } finally { clearTimeout(t); }
}

async function aaSoon(within: number): Promise<MeetingSoon[]> {
  const now = Date.now();
  const start = new Date(now - 5 * 60_000).toISOString();
  const rows = await withTimeout(async (signal) => {
    const r = await fetch(`${AA_CQ}?start=${encodeURIComponent(start)}&hours=1`, { signal, headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error(`aa ${r.status}`);
    return r.json();
  }, 9000);
  if (!Array.isArray(rows)) throw new Error('aa format');
  const seen = new Set<string>();
  const list = rows
    .filter((m) => m && m.timeUTC && /^https:\/\/\S+$/i.test(clean(m.conference_url, 600)))
    .map((m) => {
      const langs = (Array.isArray(m.languages) ? m.languages : []).map((x: unknown) => String(x).toLowerCase());
      return {
        name: clean(m.name, 120),
        start: new Date(m.timeUTC).toISOString(),
        minutes: Math.round((Date.parse(m.timeUTC) - now) / 60_000),
        url: clean(m.conference_url, 600),
        phone: clean(m.conference_phone, 60),
        notes: clean(m.conference_url_notes, 300),
        english: !langs.length || langs.includes('en'),
      };
    })
    .filter((m) => m.minutes >= -2 && m.minutes <= within && !Number.isNaN(m.minutes))
    .filter((m) => (seen.has(m.url) ? false : (seen.add(m.url), true)))
    .sort((a, b) => a.minutes - b.minutes);
  const english = list.filter((m) => m.english);
  return (english.length ? english : list).slice(0, 10).map(({ english: _e, ...m }) => m);
}

/** Online meetings of a fellowship that start in the next `within` minutes (from two minutes ago). */
export async function findMeetings(key: FellowshipKey, within = 30): Promise<FindResult> {
  if (key === 'aa') {
    // A browser can't read this directory from another site, so the web app goes straight to the list.
    if (Platform.OS === 'web') return { kind: 'link', reason: 'unreachable' };
    try {
      const meetings = await aaSoon(within);
      return meetings.length ? { kind: 'list', meetings, source: 'the Online Intergroup of A.A.' } : { kind: 'none', source: 'the Online Intergroup of A.A.' };
    } catch {
      return { kind: 'link', reason: 'unreachable' };
    }
  }
  if (key === 'na') {
    try {
      const { data, error } = await withTimeout((signal) => supabase.functions.invoke('meetings-soon', { body: { fellowship: 'na', within }, signal }), 15000);
      if (error || !Array.isArray(data?.meetings)) return { kind: 'link', reason: 'unreachable' };
      const meetings = (data.meetings as MeetingSoon[]).map((m) => ({ ...m, minutes: Math.round((Date.parse(m.start) - Date.now()) / 60_000) }));
      return meetings.length ? { kind: 'list', meetings, source: 'Virtual NA' } : { kind: 'none', source: 'Virtual NA' };
    } catch {
      return { kind: 'link', reason: 'unreachable' };
    }
  }
  return { kind: 'link', reason: 'no-feed' };
}

/** "Starts in 12 minutes · 7:00 PM", or "Starting now". */
export function whenLabel(m: MeetingSoon): string {
  const t = new Date(m.start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (m.minutes <= 0) return `Starting now · ${t}`;
  return `Starts in ${m.minutes} minute${m.minutes === 1 ? '' : 's'} · ${t}`;
}
