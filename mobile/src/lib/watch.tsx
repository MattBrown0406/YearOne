import { requireOptionalNativeModule } from 'expo-modules-core';
import { useEffect, useRef } from 'react';
import { AppState as RNAppState, Platform } from 'react-native';
import * as D from '../domain/state';
import { markDelivered, recordCheckin } from './remote';
import { useApp } from './store';

/**
 * The Apple Watch app's link to the phone (only in builds made with the "watch" profile; elsewhere the native module
 * doesn't exist and this does nothing). Sends the day count and the Contract's call person to the watch, and turns
 * a "Sober today" tapped on the watch into today's check-in.
 */
type Bridge = {
  update: (ctx: Record<string, string>) => void;
  pending: () => { type?: string; day?: string; id?: string }[];
  addListener: (event: string, fn: () => void) => { remove: () => void };
};
const bridge = Platform.OS === 'ios' ? requireOptionalNativeModule<Bridge>('WatchBridge') : null;

export function WatchSync() {
  const { state, today, pools, update, toast } = useApp();
  const loaded = !!state;
  const seen = useRef(new Set<string>());
  const last = useRef('');

  // Send what the watch shows, whenever it changes.
  useEffect(() => {
    if (!bridge || !state) return;
    const person = state.seven.find((p) => p.id === state.contract.call);
    const ctx = {
      name: state.profile.name, soberDate: state.soberDate, personName: person?.n ?? '', personPhone: person?.phone ?? '',
      checkedIn: state.days[today]?.in && !state.days[today]?.lapse ? today : '',
    };
    const key = JSON.stringify(ctx);
    if (key === last.current) return;
    last.current = key;
    try { bridge.update(ctx); } catch { /* the watch isn't reachable */ }
  }, [state, today]);

  // Check-ins from the watch: today's only, and never on a day with a reported return to use.
  useEffect(() => {
    // Wait for the account: a check-in read before it loads would be lost.
    if (!bridge || !loaded) return;
    const drain = () => {
      let msgs: ReturnType<Bridge['pending']> = [];
      try { msgs = bridge.pending(); } catch { return; }
      msgs.forEach((m) => {
        if (m.type !== 'checkin' || !m.id || seen.current.has(m.id)) return;
        seen.current.add(m.id);
        if (m.day !== today) return;
        let effect: D.Effect | null = null;
        update((s) => {
          if (s.days[today]?.in || s.days[today]?.lapse) return s;
          const r = D.checkIn(s, today, pools);
          if (r.state !== s) { recordCheckin(today, true).catch(() => {}); effect = r.effect; }
          return r.state;
        });
        const e = effect as D.Effect | null;
        if (e?.card) {
          // A postcard from a person counts as delivered once it's earned (it waits in Rewards).
          if (e.card.src === 'p') markDelivered(e.card.id).catch(() => {});
          toast('Checked in from your watch. A postcard is waiting in Rewards.');
        } else if (e) toast('Checked in from your watch.');
      });
    };
    drain();
    const sub = bridge.addListener('onWatchMessage', drain);
    const app = RNAppState.addEventListener('change', (st) => { if (st === 'active') drain(); });
    return () => { sub.remove(); app.remove(); };
  }, [today, pools, update, toast, loaded]);

  return null;
}
