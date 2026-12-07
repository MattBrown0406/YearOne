import { useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Btn, Card, Field, H1, H2, Small, T } from '../src/components/ui';
import { fieldLabel } from '../src/domain/share';
import { useApp } from '../src/lib/store';
import { supabase } from '../src/lib/supabase';
import { C, F } from '../src/lib/theme';

/**
 * The sponsor or coach view. Someone in recovery invited this person with a private link; they sign in (or create a
 * free account) and see only the numbers that person chose, for the last 30 days. Works on the web and in the app.
 */
type Person = { id: string; name: string; fields: string[]; ends_at: string | null; since: string | null };
type Day = Record<string, unknown> & { day: string };
type View_ = { name: string; fields: string[]; ends_at: string | null; days: Day[] };

const shortDay = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
const cell = (k: string, v: unknown) => {
  if (v === null || v === undefined || v === '') return '—';
  if (typeof v === 'boolean') return k === 'returns' ? (v ? 'Reported' : '') : v ? 'Yes' : 'No';
  return String(v);
};

function SignIn() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async (create: boolean) => {
    setBusy(true); setMsg('');
    const r = create ? await supabase.auth.signUp({ email: email.trim(), password: pw }) : await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
    setBusy(false);
    if (r.error) { setMsg(create ? 'Use a real email and a password of at least 10 characters.' : "That email and password didn't match."); return; }
    if (create && !r.data.session) setMsg('Check your email to confirm your address, then sign in here.');
  };
  return (
    <Card style={{ maxWidth: 440, width: '100%', alignSelf: 'center', marginTop: 30 }}>
      <H2>Sign in to see who invited you</H2>
      <Small>A free Year One account keeps their numbers private to you. Use any email.</Small>
      <Field label="Email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" testID="c-email" />
      <Field label="Password (at least 10 characters)" value={pw} onChangeText={setPw} secureTextEntry testID="c-password" />
      {msg ? <Small muted={false} style={{ color: C.coralInk, marginTop: 8 }}>{msg}</Small> : null}
      <Btn kind="ind" label={busy ? 'One moment…' : 'Sign in'} disabled={busy} onPress={() => go(false)} testID="c-signin" />
      <Btn kind="ghost" label="Create a free account" disabled={busy || pw.length < 10} onPress={() => go(true)} testID="c-signup" />
    </Card>
  );
}

export default function Coach() {
  const { session, authReady, signOut } = useApp();
  const { invite } = useLocalSearchParams<{ invite?: string }>();
  const [people, setPeople] = useState<Person[] | null>(null);
  const [view, setView] = useState<(View_ & { id: string }) | null>(null);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('coach_people');
    setPeople((data as Person[]) || []);
  }, []);

  useEffect(() => {
    if (!session) return;
    (async () => {
      const tok = String(invite || '').replace(/[^0-9a-f]/gi, '');
      if (tok) {
        const { data, error } = await supabase.rpc('coach_accept', { p_token: tok });
        if (error) setNote(/own invite/.test(error.message) ? "That's your own invite. Send the link to your sponsor or coach." : 'That invite was already used or withdrawn. Ask for a new link.');
        else setNote(`You're connected with ${(data as { name: string }).name}.`);
        if (typeof window !== 'undefined' && window.history?.replaceState) window.history.replaceState(null, '', '/app/coach');
      }
      await load();
    })();
  }, [session, invite, load]);

  const open = async (p: Person) => {
    const { data, error } = await supabase.rpc('coach_view', { p_id: p.id });
    if (error) { setNote('That person stopped sharing.'); load(); return; }
    setView({ id: p.id, ...(data as View_) });
  };

  if (!authReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 60, maxWidth: 900, width: '100%', alignSelf: 'center' }} testID="coach">
        <H1>Sponsor and coach view</H1>
        <Small>The numbers people in recovery chose to share with you, for the last 30 days. Never their notes, letters, journal or the people they call.</Small>
        {!session ? <SignIn /> : (
          <>
            {note ? <Card style={{ backgroundColor: C.mintTint }}><T>{note}</T></Card> : null}
            {view ? (
              <Card testID="coach-view">
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <H2 style={{ marginTop: 0 }}>{view.name}</H2>
                  <Btn kind="ghost" mini label="Back" onPress={() => setView(null)} />
                </View>
                {view.ends_at ? <Small muted={false} style={{ color: C.coralInk }}>{view.name} is ending sharing on {new Date(view.ends_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}.</Small> : null}
                {view.fields.length ? (
                  <ScrollView horizontal>
                    <View>
                      <View style={[st.tr, st.th]}>
                        <Text style={[st.td, st.thT, { width: 110 }]}>Day</Text>
                        {view.fields.map((f) => <Text key={f} style={[st.td, st.thT]}>{fieldLabel(f)}</Text>)}
                      </View>
                      {view.days.map((d) => (
                        <View key={d.day} style={st.tr} testID="coach-day">
                          <Text style={[st.td, { width: 110, fontFamily: F.semibold }]}>{shortDay(d.day)}</Text>
                          {view.fields.map((f) => <Text key={f} style={[st.td, f === 'returns' && d[f] ? { color: C.coralInk, fontFamily: F.bold } : null]}>{cell(f, d[f])}</Text>)}
                        </View>
                      ))}
                    </View>
                  </ScrollView>
                ) : <Small style={{ marginTop: 8 }}>{view.name} isn't sharing anything with you right now.</Small>}
                {!view.days.length ? <Small style={{ marginTop: 8 }}>Nothing yet. Their numbers appear after they next open Year One.</Small> : null}
                <Small style={{ marginTop: 10 }}>If they report a return to use, the most helpful thing is a call, not a lecture. In a crisis: 988, or 911 in an emergency.</Small>
              </Card>
            ) : (
              <Card testID="coach-people">
                <B>People sharing with you</B>
                {people === null ? <Small>Loading…</Small> : people.length ? people.map((p) => (
                  <View key={p.id} style={st.person}>
                    <View style={{ flex: 1 }}>
                      <B>{p.name}</B>
                      <Small>{p.fields.map(fieldLabel).join(', ') || 'Nothing shared right now'}</Small>
                    </View>
                    <Btn kind="ind" mini label="Open" onPress={() => open(p)} testID="coach-open" />
                  </View>
                )) : <Small style={{ marginTop: 6 }}>No one yet. When someone invites you, open their link while signed in here.</Small>}
              </Card>
            )}
            <Btn kind="ghost" mini label="Sign out" style={{ marginTop: 12, alignSelf: 'flex-start' }} onPress={signOut} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  tr: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line, alignItems: 'center' },
  th: { borderBottomWidth: 2 },
  td: { width: 120, fontFamily: F.regular, fontSize: 14, color: C.ink, paddingRight: 8 },
  thT: { fontFamily: F.bold, fontSize: 12, color: C.soft },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
});
