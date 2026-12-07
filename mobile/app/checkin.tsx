import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Card, H1, Small, T } from '../src/components/ui';
import * as D from '../src/domain/state';
import { useOrg } from '../src/lib/org';
import { useLoaded } from '../src/lib/store';
import { supabase } from '../src/lib/supabase';
import { C } from '../src/lib/theme';

/**
 * Checking in at an alumni event: the event's QR code opens yearoneapp.com/c/?e=CODE, which opens this screen in the
 * app (or the web app). It records attendance for the program, and counts as time in person on today's plan.
 */
export default function CheckIn() {
  const { e } = useLocalSearchParams<{ e?: string }>();
  const { today, update, session, state } = useLoaded();
  const router = useRouter();
  const [msg, setMsg] = useState<{ ok: boolean; title: string; body: string } | null>(null);
  const [notYet, setNotYet] = useState(false); // not in the program yet: try again once they join
  const { org } = useOrg();
  const ready = !!session && !!state;
  useEffect(() => {
    // Signed out or not set up yet: the app keeps the code and comes back here after. Someone who scanned before
    // joining their program (with its code, at sign-up) is checked in again once they've joined.
    if (!ready) return;
    const code = String(e || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
    if (!code) { setMsg({ ok: false, title: 'No check-in code', body: 'Scan the code at the event again.' }); return; }
    supabase.rpc('alumni_checkin', { p_code: code }).then(({ data, error }) => {
      if (error) {
        const m = error.message;
        setNotYet(/not enrolled/.test(m));
        setMsg({ ok: false, title: "Couldn't check you in", body:
          /not enrolled/.test(m) ? "Check-in is for alumni of the program hosting this event. If you're one of them, join with your program's code in Profile, and you'll be checked in once you've joined."
          : /not open/.test(m) ? 'Check-in opens 3 hours before the event starts and closes 8 hours after.'
          : /cancelled/.test(m) ? 'This event was cancelled.'
          : /not found/.test(m) ? "That code didn't match an event for your program."
          : 'Check your connection and scan the code again.' });
        return;
      }
      const r = data as { event_id: string; title: string; already: boolean };
      // Time in person on today's plan (counted once per event).
      update((s) => D.update(s, (x) => { x.plog[today] = { ...(x.plog[today] || {}), [`ev_${r.event_id}`]: 1 }; }));
      setMsg({ ok: true, title: r.already ? "You're already checked in" : "You're checked in", body: `${r.title}. It counts as time in person today. Enjoy it.` });
    }, () => setMsg({ ok: false, title: "Couldn't check you in", body: 'Check your connection and scan the code again.' }));
  }, [e, ready, notYet ? org?.member_id ?? null : null]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={{ padding: 20, maxWidth: 520, width: '100%', alignSelf: 'center' }} testID="checkin">
        <H1>{msg ? msg.title : 'Checking you in…'}</H1>
        {msg ? <Card style={msg.ok ? { backgroundColor: C.mintTint } : undefined}><T>{msg.body}</T></Card> : <Small>One moment.</Small>}
        <Btn kind="pri" label="Back to Today" onPress={() => router.replace('/(tabs)')} testID="checkin-done" />
      </View>
    </SafeAreaView>
  );
}
