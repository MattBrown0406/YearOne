import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { nightsFrom, type Interval, type Night } from '../domain/sleep';
import { useApp } from './store';

/**
 * Sleep from Apple Health. Off until the person turns it on. Read only (Year One never writes to Health), worked
 * out on this phone, and kept on this phone: nightly totals live in this phone's storage, never in the synced
 * record, never on Year One's servers, never shared with family or a treatment program.
 */
const keyFor = (uid: string) => `yearone.sleep.v1.${uid}`;
const SLEEP = 'HKCategoryTypeIdentifierSleepAnalysis' as const;
// Sleep stages that count as asleep: unspecified (1), core (3), deep (4), REM (5). Not "in bed" (0) or "awake" (2).
const ASLEEP = new Set([1, 3, 4, 5]);

type Saved = { on: boolean; nights: Night[]; at: number };

// Loaded only on iPhone, so the web app and Android never touch the native module.
function hk(): typeof import('@kingstinct/react-native-healthkit') | null {
  if (Platform.OS !== 'ios') return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@kingstinct/react-native-healthkit');
  } catch {
    return null;
  }
}

export const healthAvailable = () => {
  const m = hk();
  try { return !!m && m.isHealthDataAvailable(); } catch { return false; }
};

async function readNights(days = 35): Promise<Night[]> {
  const m = hk();
  if (!m) return [];
  const start = new Date(Date.now() - days * 864e5);
  const samples = await m.queryCategorySamples(SLEEP, { limit: 0, filter: { date: { startDate: start, endDate: new Date() } } });
  const asleep: Interval[] = samples
    .filter((x) => ASLEEP.has(Number(x.value)))
    .map((x) => ({ start: new Date(x.startDate).getTime(), end: new Date(x.endDate).getTime() }));
  return nightsFrom(asleep);
}

/** The person's sleep switch and the last five weeks of nights, refreshed at most every half hour. */
export function useSleep() {
  // Kept per account, so someone else signing in on this phone never sees (or adds to) another person's sleep.
  const uid = useApp().session?.user.id ?? '';
  const KEY = keyFor(uid);
  const [saved, setSaved] = useState<Saved>({ on: false, nights: [], at: 0 });
  const available = healthAvailable() && !!uid;

  const store = useCallback((v: Saved) => { setSaved(v); AsyncStorage.setItem(KEY, JSON.stringify(v)).catch(() => {}); }, [KEY]);

  const refresh = useCallback(async (force = false) => {
    const cur: Saved = JSON.parse((await AsyncStorage.getItem(KEY).catch(() => null)) || 'null') || { on: false, nights: [], at: 0 };
    setSaved(cur);
    if (!cur.on || !available || (!force && Date.now() - cur.at < 30 * 60_000)) return;
    try { store({ ...cur, nights: await readNights(), at: Date.now() }); } catch { /* keep what we had */ }
  }, [KEY, available, store]);

  useEffect(() => { refresh(); }, [refresh]);

  /** Ask Apple Health for read access to sleep, then load. Returns false if it couldn't. */
  const connect = useCallback(async () => {
    const m = hk();
    if (!m || !available) return false;
    try {
      await m.requestAuthorization({ toRead: [SLEEP] });
      const nights = await readNights();
      store({ on: true, nights, at: Date.now() });
      return true;
    } catch {
      return false;
    }
  }, [available, store]);

  /** Stop reading and forget every night stored on this phone. (Apple Health keeps its own data.) */
  const disconnect = useCallback(() => store({ on: false, nights: [], at: 0 }), [store]);

  return { available, on: saved.on, nights: saved.on ? saved.nights : null, connect, disconnect, refresh };
}
