import React, { useCallback, useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Field, H3, Seg, Small, T } from '../components/ui';
import { nearYou } from '../domain/region';
import { useOrg } from '../lib/org';
import { useLoaded } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C, F } from '../lib/theme';

/**
 * An alum's community page for the treatment program they joined: updates and events from its alumni
 * coordinators, regional alumni groups, and (for alumni who share their name) a direct conversation with the
 * coordinators. Alumni never see each other here.
 */
type Post = { id: string; title: string; body: string; author: string; created_at: string; audience: string };
type Event = { id: string; title: string; details: string; starts_at: string; location: string; online_url: string; cancelled: boolean; audience: string; my_rsvp: 'going' | 'maybe' | 'no' | null; going: number };
type Group = { id: string; name: string; area: string; joined: boolean };
type Msg = { id: string; from_staff: boolean; sender: string; body: string; created_at: string; read: boolean };
export type AlumniHome = { identified: boolean; groups: Group[]; posts: Post[]; events: Event[]; messages: Msg[]; unread: number };

export async function loadAlumni(): Promise<AlumniHome | null> {
  const { data, error } = await supabase.rpc('alumni_home');
  if (error) throw error;
  return (data as AlumniHome | null) || null;
}

/** A light summary for the Today header: unread messages and the next event. Refreshes when asked. */
export function useAlumniSummary(active: boolean) {
  const [home, setHome] = useState<AlumniHome | null>(null);
  const refresh = useCallback(() => { if (active) loadAlumni().then(setHome, () => {}); }, [active]);
  useEffect(() => { if (active) refresh(); else setHome(null); }, [active, refresh]);
  return { home, refresh };
}

const when = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

export function AlumniSheet({ start = 'updates' }: { start?: 'updates' | 'events' | 'groups' | 'messages' }) {
  const { state: s, toast } = useLoaded();
  const { org, setIdentified } = useOrg();
  const [tab, setTab] = useState(start);
  const [home, setHome] = useState<AlumniHome | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => loadAlumni().then(setHome, () => toast("Couldn't load right now. Check your connection.")), [toast]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => { if (tab === 'messages' && home?.unread) supabase.rpc('alumni_read').then(() => reload(), () => {}); }, [tab, home?.unread, reload]);
  if (!org) return null;
  const name = org.short_name || org.name;
  const act = async (fn: () => PromiseLike<{ error: unknown }>, done?: string) => {
    setBusy(true);
    const { error } = await fn();
    setBusy(false);
    if (error) { toast("Couldn't do that right now. Try again."); return; }
    if (done) toast(done);
    reload();
  };
  const groups = home ? [...home.groups].sort((a, b) => Number(nearYou(s.profile.region, b)) - Number(nearYou(s.profile.region, a)) || a.name.localeCompare(b.name)) : [];
  return (
    <Sheet testID="alumni">
      <SheetTitle kicker={`${name} alumni`} title="Your alumni community" />
      <Seg options={[['updates', 'Updates'], ['events', 'Events'], ['groups', 'Groups'], ['messages', 'Messages']]} value={tab} onChange={setTab} />
      {!home ? <Small style={{ marginTop: 12 }}>Loading…</Small> : null}

      {home && tab === 'updates' ? (
        home.posts.length ? home.posts.map((p) => (
          <Card key={p.id} testID="alumni-post">
            <H3>{p.title}</H3>
            <Small>{p.author} · {day(p.created_at)} · {p.audience}</Small>
            {p.body ? <T style={{ marginTop: 6 }}>{p.body}</T> : null}
          </Card>
        )) : <Card><Small>No updates yet. {name}'s alumni team will post news here.</Small></Card>
      ) : null}

      {home && tab === 'events' ? (
        home.events.length ? home.events.map((e) => (
          <Card key={e.id} testID="alumni-event">
            <H3>{e.title}</H3>
            <Small muted={false} style={{ color: e.cancelled ? C.coralInk : C.ink, fontFamily: F.semibold }}>{e.cancelled ? 'Cancelled' : when(e.starts_at)}</Small>
            <Small>{[e.location, e.audience].filter(Boolean).join(' · ')}{e.going ? ` · ${e.going} going` : ''}</Small>
            {e.details ? <T style={{ marginTop: 6 }}>{e.details}</T> : null}
            {e.online_url && !e.cancelled ? <Btn kind="ghost" mini label="Join online" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => Linking.openURL(e.online_url).catch(() => {})} /> : null}
            {e.cancelled ? null : (
              <View style={{ marginTop: 8 }}>
                <Seg options={[['going', 'Going'], ['maybe', 'Maybe'], ['no', "Can't make it"]]} value={e.my_rsvp ?? ('' as 'going')}
                  onChange={(v) => act(() => supabase.rpc('alumni_rsvp', { p_event: e.id, p_status: v }), v === 'going' ? "You're going. See you there." : 'Saved.')} />
              </View>
            )}
          </Card>
        )) : <Card><Small>No events coming up. When {name} plans alumni meetups, they'll be here.</Small></Card>
      ) : null}

      {home && tab === 'groups' ? (
        <>
          <Small style={{ marginTop: 8 }}>Join the groups near you to see their updates and events. {name} sees how many people are in each group, and sees your name only if you share it.</Small>
          {groups.length ? groups.map((g) => (
            <Card key={g.id} testID="alumni-group">
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <B>{g.name}</B>
                  <Small>{[g.area, nearYou(s.profile.region, g) ? 'Near you' : ''].filter(Boolean).join(' · ')}</Small>
                </View>
                <Btn kind={g.joined ? 'ghost' : 'ind'} mini label={g.joined ? 'Leave' : 'Join'} disabled={busy}
                  onPress={() => act(() => supabase.rpc('alumni_join_group', { p_group: g.id, p_on: !g.joined }), g.joined ? `You left ${g.name}.` : `You joined ${g.name}.`)} />
              </View>
            </Card>
          )) : <Card><Small>No regional groups yet.</Small></Card>}
        </>
      ) : null}

      {home && tab === 'messages' ? (
        home.identified ? (
          <>
            <Small style={{ marginTop: 8 }}>A private conversation with {name}'s alumni team. Only they can read it. For a crisis, call or text 988, or call 911.</Small>
            {home.messages.map((m) => (
              <View key={m.id} style={{ alignSelf: m.from_staff ? 'flex-start' : 'flex-end', maxWidth: '85%', marginTop: 8, padding: 12, borderRadius: 16, backgroundColor: m.from_staff ? C.paper : C.violetTint }} testID="alumni-msg">
                <Small>{m.from_staff ? m.sender : 'You'} · {when(m.created_at)}</Small>
                <T style={{ marginTop: 2 }}>{m.body}</T>
              </View>
            ))}
            <Field label="Message" value={msg} onChangeText={setMsg} multiline maxLength={2000} testID="alumni-msg-x" />
            <Btn kind="pri" label="Send" disabled={busy || !msg.trim()} testID="alumni-msg-send"
              onPress={() => act(async () => { const r = await supabase.rpc('alumni_message', { p_body: msg }); if (!r.error) setMsg(''); return r; })} />
          </>
        ) : (
          <Card>
            <H3>Talk with {name}'s alumni team</H3>
            <Small>Direct messages need {name} to know who you are. If you'd like that, let them see you by name: they'll see your first name and your progress, never your journal, letters or notes. You can go back to anonymous any time.</Small>
            <Btn kind="ind" label="Let my program see me by name" disabled={busy} testID="alumni-identify"
              onPress={async () => { try { setBusy(true); await setIdentified(true); await reload(); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't change that."); } finally { setBusy(false); } }} />
          </Card>
        )
      ) : null}
    </Sheet>
  );
}
