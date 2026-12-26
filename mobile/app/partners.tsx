import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Btn, Card, Choice, Field, H1, H2, H3, Seg, Small, T } from '../src/components/ui';
import { addDays, parse, parseUS, tmin, today as todayStr, type DateStr } from '../src/domain/dates';
import { BrandProvider, brandFrom } from '../src/lib/brand';
import { useApp } from '../src/lib/store';
import { supabase } from '../src/lib/supabase';
import { C, F } from '../src/lib/theme';
import { AlertsCard, Discharges, EventCheckin, extraCsv, MonthlyReports, PlanLibrary, ReportExtras, SupportLine, type ReportExtra } from '../src/partners/Extras';

/**
 * The partner portal: outcome reports for treatment center staff. Totals only, for groups of 11 or more; the
 * database withholds anything smaller, so nothing here can point to one person.
 */
type StaffOrg = {
  id: string; name: string; short_name: string; color_primary: string; color_accent: string; logo_path: string | null; role: string;
  support_phone?: string; support_hours?: string;
  programs: { id: string; name: string; codes: string[] }[];
};
type Pct = number | null;
type Report = ReportExtra & {
  min_group: number; cohort: number | null; cohort_suppressed: boolean; overlap_suppressed?: boolean;
  by_month: { month: string; n: number | null; suppressed: boolean }[];
  milestones: { day: number; eligible: number | null; suppressed: boolean; active: Pct; sober: Pct; returned: Pct; lost: Pct }[];
  comeback: { n: number | null; suppressed: boolean; pct: Pct };
  engagement: {
    members: number | null; suppressed: boolean; checkins_per_week: number | null; kept_pct: Pct; meetings_per_week: number | null;
    plan_pct: Pct; med_pct: Pct; med_suppressed: boolean; rides_per_month: number | null; ride_before: number | null; ride_after: number | null;
  };
  seven3_pct: Pct;
};

type Person = {
  member_id: string; first_name: string; program: string; discharged_on: string; days_since_discharge: number; last_seen: string | null;
  last_checkin_d: number | null; last_return_d: number | null; checkins_7: number; meetings_7: number; plan_7: number | null;
  alerts?: boolean; appts_went_30?: number; appts_due_30?: number; capital?: number | null;
};
type Sent = { id: string; purpose: 'postcard' | 'milestone' | 'hard_moment'; open_at_days: number | null; sender_label: string; body: string; recipients: number; created_at: string; to: string };
const KINDS: [Sent['purpose'], string, string][] = [
  ['postcard', 'Message of support', "Arrives as a postcard on a day they keep (sober and their day's plan)."],
  ['milestone', 'Milestone letter', 'Sealed until they reach a milestone, then opens as a letter.'],
  ['hard_moment', 'For hard moments', 'Waits in Support, for when obsessive thoughts about using show up.'],
];
const KIND_LABEL: Record<Sent['purpose'], string> = { postcard: 'Message of support', milestone: 'Milestone letter', hard_moment: 'For hard moments' };
const MILESTONES: [number, string][] = [[30, '30 days'], [60, '60 days'], [90, '90 days'], [180, '6 months'], [270, '9 months'], [365, '1 year']];

function Compose({ org, people, to, setTo, onSent }: { org: StaffOrg; people: Person[]; to: string; setTo: (v: string) => void; onSent: () => void }) {
  const { toast } = useApp();
  const [kind, setKind] = useState<Sent['purpose']>('postcard');
  const [day, setDay] = useState(30);
  const [sender, setSender] = useState(`The team at ${org.short_name || org.name}`);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  // to: 'all', 'p:<program id>' or 'm:<member id>'
  const options: [string, string][] = [
    ['all', 'All alumni'],
    ...org.programs.map((p) => [`p:${p.id}`, `${p.name} alumni`] as [string, string]),
    ...people.map((x) => [`m:${x.member_id}`, `${x.first_name} (${x.program})`] as [string, string]),
  ];
  const send = async () => {
    if (!body.trim()) { toast('Write the message first.'); return; }
    setBusy(true);
    const { data, error } = await supabase.rpc('org_send', {
      p_org: org.id,
      p_program: to.startsWith('p:') ? to.slice(2) : null,
      p_member: to.startsWith('m:') ? to.slice(2) : null,
      p_purpose: kind,
      p_open_at: kind === 'milestone' ? day : null,
      p_sender: sender,
      p_body: body,
    });
    setBusy(false);
    if (error) {
      toast(/daily limit/.test(error.message) ? "That's 50 messages today. Try again tomorrow." : /not available/.test(error.message) ? 'That person no longer shares their name with you.' : "Couldn't send. Check the message and try again.");
      return;
    }
    toast(`Sent to ${data} ${data === 1 ? 'person' : 'people'}.`);
    setBody('');
    onSent();
  };
  return (
    <Card testID="compose">
      <H3>Send a message</H3>
      <Choice label="To" options={options} value={to} onChange={setTo} />
      {to === 'all' || to.startsWith('p:') ? <Small style={{ marginTop: 4 }}>Everyone enrolled gets it, including alumni who stay anonymous. You won't see who they are.</Small> : null}
      <Choice label="Kind" options={KINDS.map(([k, l]) => [k, l] as [Sent['purpose'], string])} value={kind} onChange={setKind} />
      <Small style={{ marginTop: 4 }}>{KINDS.find(([k]) => k === kind)?.[2]}</Small>
      {kind === 'milestone' ? <Choice label="Opens at" options={MILESTONES} value={day} onChange={setDay} /> : null}
      <Field label="Signed" value={sender} onChangeText={setSender} maxLength={80} testID="compose-from" />
      <Field label="Message" value={body} onChangeText={setBody} multiline maxLength={1000} testID="compose-body"
        placeholder={kind === 'hard_moment' ? 'This feeling passes. Call someone, then call us if you need to. We believe in you.' : 'Thirty days. We remember the first week, and we are proud of you.'} />
      <Small style={{ marginTop: 4 }}>Warm and specific works best. No guilt, no "you should", and no claims you can't stand behind.</Small>
      <Btn kind="pri" label={busy ? 'Sending…' : 'Send'} disabled={busy} onPress={send} testID="compose-send" />
    </Card>
  );
}


type HubGroup = { id: string; name: string; area: string; active: boolean; members: number; named: string[] };
type HubEvent = { id: string; title: string; details: string; starts_at: string; location: string; online_url: string; cancelled: boolean; program_id: string | null; group_id: string | null; going: number; maybe: number; named_going: string[]; checked_in?: number; named_checked_in?: string[]; checkin_code?: string | null };
type HubPost = { id: string; title: string; body: string; author: string; created_at: string; audience: string };
type Thread = { member_id: string; first_name: string; last_at: string | null; last: string | null; waiting: number; urgent?: number };
type Hub = { groups: HubGroup[]; events: HubEvent[]; posts: HubPost[]; threads: Thread[] };
type DM = { id: string; from_staff: boolean; sender: string; body: string; created_at: string; read: boolean; urgent?: boolean };

const whenFull = (iso: string) => new Date(iso).toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });

/** Ask the server to notify the alumni an update, event or reply is for. Returns how many phones it reached. */
async function pushOut(kind: 'post' | 'event' | 'reply', id: unknown): Promise<number | null> {
  if (typeof id !== 'string') return null;
  const { data, error } = await supabase.functions.invoke('alumni-push', { body: { kind, id } });
  return error ? null : (data as { sent: number }).sent;
}
const notified = (n: number | null) => (n === null ? '' : n ? ` Notified ${n} phone${n === 1 ? '' : 's'}.` : '');

/** Alumni coordinators: updates, events, regional groups and one-to-one conversations. */
function AlumniHub({ org, manager }: { org: StaffOrg; manager: boolean }) {
  const { toast } = useApp();
  const [tab, setTab] = useState<'updates' | 'events' | 'groups' | 'messages'>('updates');
  const [hub, setHub] = useState<Hub | null>(null);
  const [busy, setBusy] = useState(false);
  const signDefault = `The alumni team at ${org.short_name || org.name}`;
  // forms
  const [aud, setAud] = useState('all');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sign, setSign] = useState(signDefault);
  const [ev, setEv] = useState({ title: '', date: '', time: '7:00 pm', location: '', online: '', details: '' });
  const [grp, setGrp] = useState({ name: '', area: '' });
  const [thread, setThread] = useState<{ t: Thread; msgs: DM[] } | null>(null);
  const [reply, setReply] = useState('');

  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc('org_hub', { p_org: org.id });
    if (error) { toast("Couldn't load the alumni community."); return; }
    setHub(data as Hub);
  }, [org.id, toast]);
  useEffect(() => { load(); }, [load]);

  const audiences: [string, string][] = [
    ['all', 'All alumni'],
    ...org.programs.map((p) => [`p:${p.id}`, `${p.name} alumni`] as [string, string]),
    ...(hub?.groups.filter((g) => g.active).map((g) => [`g:${g.id}`, g.name] as [string, string]) ?? []),
  ];
  const audArgs = (a: string) => ({ p_program: a.startsWith('p:') ? a.slice(2) : null, p_group: a.startsWith('g:') ? a.slice(2) : null });
  const run = async (fn: () => PromiseLike<{ data?: unknown; error: { message: string } | null }>, done: string, push?: 'post' | 'event' | 'reply') => {
    setBusy(true);
    const { data, error } = await fn();
    if (error) { setBusy(false); toast(/daily limit/.test(error.message) ? 'That limit is reached for today.' : /not available/.test(error.message) ? 'That alum no longer shares their name.' : "Couldn't save. Check the details and try again."); return false; }
    const n = push ? await pushOut(push, data) : null;
    setBusy(false);
    toast(done + notified(n));
    await load();
    return true;
  };
  const openThread = async (t: Thread) => {
    const { data, error } = await supabase.rpc('org_thread', { p_org: org.id, p_member: t.member_id });
    if (error) { toast("Couldn't open that conversation."); return; }
    setThread({ t, msgs: data as DM[] });
  };

  return (
    <View testID="hub">
      <Seg options={[['updates', 'Updates'], ['events', 'Events'], ['groups', 'Regional groups'], ['messages', hub?.threads.some((t) => t.urgent) ? 'Messages (support)' : hub?.threads.some((t) => t.waiting) ? 'Messages •' : 'Messages']]} value={tab} onChange={setTab} />
      {!hub ? <Small style={{ marginTop: 10 }}>Loading…</Small> : null}

      {hub && tab === 'updates' ? (
        <>
          {manager ? (
            <Card testID="hub-post-form">
              <H3>Post an update</H3>
              <Small>Shows in the Alumni community page of everyone it's for, straight away, with a notification (at most one update a day per person, discreet on the lock screen unless they chose otherwise).</Small>
              <Choice label="For" options={audiences} value={aud} onChange={setAud} />
              <Field label="Title" value={title} onChangeText={setTitle} maxLength={120} testID="hub-post-title" />
              <Field label="Details" value={body} onChangeText={setBody} multiline maxLength={2000} testID="hub-post-body" />
              <Field label="Signed" value={sign} onChangeText={setSign} maxLength={80} />
              <Btn kind="pri" label="Post" disabled={busy || !title.trim()} testID="hub-post-go" onPress={async () => {
                if (await run(() => supabase.rpc('org_post_add', { p_org: org.id, ...audArgs(aud), p_author: sign, p_title: title, p_body: body }), 'Posted.', 'post')) { setTitle(''); setBody(''); }
              }} />
            </Card>
          ) : null}
          {hub.posts.map((p) => (
            <Card key={p.id}>
              <B>{p.title}</B>
              <Small>{p.audience} · {whenFull(p.created_at)} · {p.author}</Small>
              {p.body ? <T style={{ marginTop: 4 }}>{p.body}</T> : null}
              {manager ? <Btn kind="ghost" mini label="Delete" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => run(() => supabase.rpc('org_post_delete', { p_org: org.id, p_post: p.id }), 'Deleted.')} /> : null}
            </Card>
          ))}
        </>
      ) : null}

      {hub && tab === 'events' ? (
        <>
          {manager ? (
            <Card testID="hub-event-form">
              <H3>Plan an event</H3>
              <Choice label="For" options={audiences} value={aud} onChange={setAud} />
              <Field label="Name" placeholder="Alumni dinner, sober softball, a speaker night…" value={ev.title} onChangeText={(v) => setEv({ ...ev, title: v })} maxLength={120} testID="hub-ev-title" />
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <View style={{ flex: 1 }}><Field label="Date" placeholder="MM/DD/YYYY" value={ev.date} onChangeText={(v) => setEv({ ...ev, date: v })} maxLength={10} testID="hub-ev-date" /></View>
                <View style={{ flex: 1 }}><Field label="Time (your time zone)" value={ev.time} onChangeText={(v) => setEv({ ...ev, time: v })} maxLength={10} testID="hub-ev-time" /></View>
              </View>
              <Field label="Where" placeholder="Address, or Online" value={ev.location} onChangeText={(v) => setEv({ ...ev, location: v })} maxLength={200} testID="hub-ev-where" />
              <Field label="Online link (optional, https://…)" value={ev.online} onChangeText={(v) => setEv({ ...ev, online: v.trim() })} autoCapitalize="none" maxLength={500} />
              <Field label="Details" value={ev.details} onChangeText={(v) => setEv({ ...ev, details: v })} multiline maxLength={2000} />
              <Btn kind="pri" label="Create event" disabled={busy} testID="hub-ev-go" onPress={async () => {
                const d = parseUS(ev.date.trim()); const m = tmin(ev.time.trim());
                if (!ev.title.trim() || !d || m === null) { toast('Add a name, a date like 03/14/2026 and a time like 7:00 pm.'); return; }
                if (ev.online && !/^https:\/\//.test(ev.online)) { toast('Online links need to start with https://'); return; }
                const at = parse(d); at.setHours(Math.floor(m / 60), m % 60, 0, 0);
                if (await run(() => supabase.rpc('org_event_save', { p_org: org.id, p_id: null, ...audArgs(aud), p_title: ev.title, p_details: ev.details, p_starts: at.toISOString(), p_location: ev.location, p_online: ev.online, p_cancelled: false }), 'Event created.', 'event')) {
                  setEv({ title: '', date: '', time: '7:00 pm', location: '', online: '', details: '' });
                }
              }} />
            </Card>
          ) : null}
          {hub.events.map((e) => (
            <Card key={e.id} testID="hub-event">
              <B>{e.title}{e.cancelled ? ' (cancelled)' : ''}</B>
              <Small>{whenFull(e.starts_at)}{e.location ? ` · ${e.location}` : ''}</Small>
              <Small muted={false}>{e.going} going · {e.maybe} maybe{e.named_going.length ? ` · named: ${e.named_going.join(', ')}` : ''}</Small>
              <Small>Alumni who stay anonymous are counted, never named.</Small>
              {e.cancelled ? null : <EventCheckin org={org} event={e} manager={manager} />}
              {manager ? (
                <Btn kind="ghost" mini label={e.cancelled ? 'Restore event' : 'Cancel event'} style={{ marginTop: 6, alignSelf: 'flex-start' }}
                  onPress={() => run(() => supabase.rpc('org_event_save', { p_org: org.id, p_id: e.id, p_program: e.program_id, p_group: e.group_id, p_title: e.title, p_details: e.details, p_starts: e.starts_at, p_location: e.location, p_online: e.online_url, p_cancelled: !e.cancelled }), e.cancelled ? 'Event restored.' : 'Event cancelled. Alumni will see it marked cancelled.')} />
              ) : null}
            </Card>
          ))}
        </>
      ) : null}

      {hub && tab === 'groups' ? (
        <>
          {manager ? (
            <Card testID="hub-group-form">
              <H3>Add a regional group</H3>
              <Small>Alumni pick the groups near them; the app suggests ones that match the state in their profile. Name the area clearly, like "Phoenix, AZ" or "Northern California".</Small>
              <Field label="Group name" placeholder="Phoenix area alumni" value={grp.name} onChangeText={(v) => setGrp({ ...grp, name: v })} maxLength={60} testID="hub-grp-name" />
              <Field label="Area" placeholder="Phoenix, AZ" value={grp.area} onChangeText={(v) => setGrp({ ...grp, area: v })} maxLength={60} testID="hub-grp-area" />
              <Btn kind="pri" label="Add group" disabled={busy || grp.name.trim().length < 2} testID="hub-grp-go" onPress={async () => {
                if (await run(() => supabase.rpc('org_group_save', { p_org: org.id, p_id: null, p_name: grp.name, p_area: grp.area, p_active: true }), 'Group added.')) setGrp({ name: '', area: '' });
              }} />
            </Card>
          ) : null}
          {hub.groups.map((g) => (
            <Card key={g.id} testID="hub-group">
              <B>{g.name}{g.active ? '' : ' (closed)'}</B>
              <Small>{[g.area, `${g.members} ${g.members === 1 ? 'member' : 'members'}`].filter(Boolean).join(' · ')}{g.named.length ? ` · named: ${g.named.join(', ')}` : ''}</Small>
              {manager ? <Btn kind="ghost" mini label={g.active ? 'Close group' : 'Reopen group'} style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => run(() => supabase.rpc('org_group_save', { p_org: org.id, p_id: g.id, p_name: g.name, p_area: g.area, p_active: !g.active }), 'Saved.')} /> : null}
            </Card>
          ))}
        </>
      ) : null}

      {hub && tab === 'messages' ? (
        thread ? (
          <Card testID="hub-thread">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <H3>{thread.t.first_name}</H3>
              <Btn kind="ghost" mini label="Back" onPress={() => { setThread(null); load(); }} />
            </View>
            {thread.msgs.map((m) => (
              <View key={m.id} style={{ alignSelf: m.from_staff ? 'flex-end' : 'flex-start', maxWidth: '85%', marginTop: 8, padding: 12, borderRadius: 16, backgroundColor: m.from_staff ? C.violetTint : C.mist }}>
                <Small>{m.from_staff ? m.sender : thread.t.first_name} · {whenFull(m.created_at)}{m.from_staff && m.read ? ' · read' : ''}</Small>
                {m.urgent ? <Small muted={false} style={{ color: C.coralInk, fontFamily: F.semibold }}>Asked for support soon</Small> : null}
                <T style={{ marginTop: 2 }}>{m.body}</T>
              </View>
            ))}
            {manager ? (
              <>
                <Field label="Reply" value={reply} onChangeText={setReply} multiline maxLength={2000} testID="hub-reply" />
                <Field label="Signed" value={sign} onChangeText={setSign} maxLength={80} />
                <Btn kind="pri" label="Send" disabled={busy || !reply.trim()} testID="hub-reply-go" onPress={async () => {
                  if (await run(() => supabase.rpc('org_reply', { p_org: org.id, p_member: thread.t.member_id, p_sender: sign, p_body: reply }), 'Sent.', 'reply')) { setReply(''); openThread(thread.t); }
                }} />
              </>
            ) : null}
            <Small style={{ marginTop: 8 }}>If someone is in danger, they need 911 or 988, not a message. Follow your center's crisis policy.</Small>
          </Card>
        ) : (
          <Card testID="hub-threads">
            <Small>Conversations with alumni who share their name. Anonymous alumni can't be messaged one to one; reach them with updates and messages to the group.</Small>
            {hub.threads.length ? hub.threads.map((t) => (
              <View key={t.member_id} style={st.person}>
                <View style={{ flex: 1 }}>
                  <B>{t.first_name}{t.waiting ? ` · ${t.waiting} waiting` : ''}</B>
                  {t.urgent ? <Small muted={false} style={{ color: C.coralInk, fontFamily: F.semibold }}>Asked for support soon</Small> : null}
                  <Small numberOfLines={1}>{t.last ?? 'No messages yet'}</Small>
                </View>
                <Btn kind={t.urgent || t.waiting ? 'ind' : 'ghost'} mini label="Open" onPress={() => openThread(t)} testID="hub-thread-open" />
              </View>
            )) : <Small style={{ marginTop: 8 }}>No one shares their name yet.</Small>}
          </Card>
        )
      ) : null}
    </View>
  );
}

const WINDOWS: [string, string][] = [['3', 'Last 3 months'], ['6', 'Last 6 months'], ['12', 'Last 12 months'], ['all', 'All time']];
const MS_LABEL: Record<number, string> = { 30: '30 days', 60: '60 days', 90: '90 days', 180: '6 months', 270: '9 months', 365: '1 year' };
const pct = (v: Pct) => (v === null || v === undefined ? '—' : `${v}%`);
const num = (v: number | null | undefined) => (v === null || v === undefined ? '—' : String(v));

function SignIn() {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Card style={{ maxWidth: 420, width: '100%', alignSelf: 'center', marginTop: 40 }}>
      <H2>Partner portal</H2>
      <Small>For treatment center staff. Use the account Year One set up for you.</Small>
      <Field label="Work email" value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" autoComplete="email" testID="p-email" />
      <Field label="Password" value={pw} onChangeText={setPw} secureTextEntry autoComplete="current-password" testID="p-password" />
      {msg ? <Small muted={false} style={{ color: C.coralInk, marginTop: 8 }}>{msg}</Small> : null}
      <Btn kind="ind" label={busy ? 'One moment…' : 'Sign in'} disabled={busy} testID="p-signin" onPress={async () => {
        setBusy(true); setMsg('');
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password: pw });
        setBusy(false);
        if (error) setMsg("That email and password didn't match.");
      }} />
    </Card>
  );
}

function toCsv(o: StaffOrg, program: string, windowLabel: string, r: Report) {
  const rows: (string | number)[][] = [['Year One outcomes report'], ['Center', o.name], ['Program', program], ['Discharged', windowLabel], ['Generated', todayStr()], ['Groups under', r.min_group, 'people are withheld'], []];
  rows.push(['People enrolled', r.overlap_suppressed ? 'withheld (too close to a wider view)' : r.cohort_suppressed || r.cohort === null ? `fewer than ${r.min_group}` : r.cohort]);
  rows.push([]);
  rows.push(['Days since discharge', 'People', 'Still checking in (%)', 'Self-reported continuous sobriety (%)', 'Reported a return to use (%)', 'Lost to follow-up (%)']);
  r.milestones.forEach((m) => rows.push([MS_LABEL[m.day], m.suppressed ? `fewer than ${r.min_group}` : num(m.eligible), pct(m.active), pct(m.sober), pct(m.returned), pct(m.lost)]));
  rows.push([]);
  rows.push(['Came back within 7 days of a return to use (%)', r.comeback.suppressed ? 'withheld' : pct(r.comeback.pct)]);
  const e = r.engagement;
  rows.push(['Check-ins per week', num(e.checkins_per_week)], ['Days kept (%)', pct(e.kept_pct)], ['Meetings per week', num(e.meetings_per_week)],
    ['Plan done (%)', pct(e.plan_pct)], ['Medication doses taken (%)', e.med_suppressed ? 'withheld' : pct(e.med_pct)],
    ['Not Alone uses per member per month', num(e.rides_per_month)], ['Obsessive thoughts before Not Alone (0-10)', num(e.ride_before)],
    ['Obsessive thoughts after Not Alone (0-10)', num(e.ride_after)], ['3 or more people in their Seven (%)', pct(r.seven3_pct)]);
  rows.push(...extraCsv(r));
  return rows.map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
}

export default function Partners() {
  const { session, authReady, signOut, toast } = useApp();
  const [orgs, setOrgs] = useState<StaffOrg[] | null>(null);
  const [orgId, setOrgId] = useState('');
  const [program, setProgram] = useState('');
  const [win, setWin] = useState('12');
  const [report, setReport] = useState<Report | null>(null);
  const [err, setErr] = useState('');
  const [pw, setPw] = useState('');
  const [people, setPeople] = useState<Person[]>([]);
  const [sent, setSent] = useState<Sent[]>([]);
  const [to, setTo] = useState('all');

  const loadOrgs = useCallback(() => {
    if (!session) { setOrgs(null); return; }
    supabase.rpc('my_staff_orgs').then(({ data, error }) => {
      if (error) { setErr("Couldn't load your centers."); setOrgs([]); return; }
      const list = (data as StaffOrg[]) || [];
      setOrgs(list);
      if (list[0]) setOrgId((cur) => cur || list[0].id);
    });
  }, [session]);
  useEffect(() => { loadOrgs(); }, [loadOrgs]);

  const org = orgs?.find((o) => o.id === orgId) || null;
  const from: DateStr | null = win === 'all' ? null : addDays(todayStr(), -Math.round(Number(win) * 30.4));

  const load = useCallback(async () => {
    if (!org) return;
    setReport(null); setErr('');
    const { data, error } = await supabase.rpc('org_report', { p_org: org.id, p_program: program || null, p_from: from, p_to: null });
    if (error) { setErr("Couldn't load the report. Try again."); return; }
    setReport(data as Report);
  }, [org, program, from]);
  useEffect(() => { load(); }, [load]);

  const loadPeople = useCallback(async () => {
    if (!org) return;
    const [p, m] = await Promise.all([supabase.rpc('org_people', { p_org: org.id }), supabase.rpc('org_sent', { p_org: org.id })]);
    setPeople(((p.data as Person[]) || []));
    setSent(((m.data as Sent[]) || []));
  }, [org]);
  useEffect(() => { loadPeople(); }, [loadPeople]);
  const manager = org?.role === 'manager' || org?.role === 'admin';

  const brand = useMemo(() => brandFrom(org), [org]);
  const programName = program ? org?.programs.find((p) => p.id === program)?.name || '' : 'All programs';
  const windowLabel = WINDOWS.find(([k]) => k === win)?.[1] || '';

  const exportCsv = async () => {
    if (!org || !report) return;
    const csv = toCsv(org, programName, windowLabel, report);
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `year-one-outcomes-${(org.short_name || org.name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${todayStr()}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } else {
      await Share.share({ message: csv }).catch(() => {});
    }
  };

  if (!authReady) return <View style={{ flex: 1, backgroundColor: C.bg }} />;
  return (
    <BrandProvider brand={brand}>
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView contentContainerStyle={{ padding: 18, paddingBottom: 60, maxWidth: 960, width: '100%', alignSelf: 'center' }} testID="partners">
          {!session ? <SignIn /> : orgs === null ? <Small>Loading…</Small> : !orgs.length ? (
            <Card>
              <H2>No center linked to this account</H2>
              <Small>This account isn't set up for a treatment center's reports. Contact Year One at support@yearoneapp.com.</Small>
              <Btn kind="ghost" label="Sign out" onPress={signOut} />
            </Card>
          ) : org ? (
            <>
              <View style={st.header}>
                <LinearGradient colors={brand.hero} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                  {brand.logoUrl ? <Image source={{ uri: brand.logoUrl }} style={st.logo} resizeMode="contain" accessibilityLabel={`${org.name} logo`} /> : null}
                  <View style={{ flex: 1 }}>
                    <Text style={st.hName}>{org.name}</Text>
                    <Text style={st.hSub}>Alumni outcomes · Year One partner portal</Text>
                  </View>
                </View>
              </View>
              {orgs.length > 1 ? <Choice label="Center" options={orgs.map((o) => [o.id, o.name] as [string, string])} value={orgId} onChange={(v) => { setOrgId(v); setProgram(''); }} /> : null}
              <Choice label="Program" options={[['', 'All programs'], ...org.programs.map((p) => [p.id, p.name] as [string, string])]} value={program} onChange={setProgram} />
              <Small style={{ marginTop: 10, color: C.soft }}>Discharged</Small>
              <Seg options={WINDOWS} value={win} onChange={setWin} />
              {err ? <Small muted={false} style={{ color: C.coralInk, marginTop: 8 }}>{err}</Small> : null}
              <AlertsCard org={org} manager={manager} sign={`${org.short_name || org.name} staff`} />

              {!report ? <Small style={{ marginTop: 14 }}>Loading the report…</Small> : (
                <View testID="report">
                  <Card>
                    <Text style={st.big} testID="cohort">{report.overlap_suppressed ? 'Withheld' : report.cohort_suppressed ? `Fewer than ${report.min_group}` : report.cohort}</Text>
                    <Small>alumni enrolled ({programName.toLowerCase()}, {windowLabel.toLowerCase()})</Small>
                    {report.overlap_suppressed ? (
                      <Small style={{ marginTop: 6 }} testID="overlap">
                        This view is withheld: a wider view (a longer time or all programs) has fewer than {report.min_group} more people, so comparing
                        the two could identify someone. Choose a longer time or all programs.
                      </Small>
                    ) : report.cohort_suppressed ? <Small style={{ marginTop: 6 }}>Reports appear once at least {report.min_group} people are enrolled, so no one can be identified.</Small> : null}
                  </Card>

                  <H2>After discharge</H2>
                  <Card>
                    <View style={[st.tr, st.th]}>
                      {['Days since discharge', 'People', 'Still checking in', 'Sober (self-reported)', 'Returned to use', 'Lost to follow-up'].map((h) => <Text key={h} style={[st.td, st.thT]}>{h}</Text>)}
                    </View>
                    {report.milestones.map((m) => (
                      <View key={m.day} style={st.tr} testID={`ms-${m.day}`}>
                        <Text style={[st.td, { fontFamily: F.bold }]}>{MS_LABEL[m.day]}</Text>
                        {m.suppressed ? <Text style={[st.td, { flex: 5, color: C.soft }]}>Not shown: fewer than {report.min_group} people have reached this yet</Text> : (
                          <>
                            <Text style={st.td}>{num(m.eligible)}</Text>
                            <Text style={st.td}>{pct(m.active)}</Text>
                            <Text style={[st.td, { fontFamily: F.bold, color: C.ink }]}>{pct(m.sober)}</Text>
                            <Text style={st.td}>{pct(m.returned)}</Text>
                            <Text style={st.td}>{pct(m.lost)}</Text>
                          </>
                        )}
                      </View>
                    ))}
                    <Small style={{ marginTop: 8 }}>
                      Everyone enrolled is counted. "Lost to follow-up" means no check-in in the week before that day; they are never dropped from the count.
                    </Small>
                  </Card>

                  <Card>
                    <H3>Coming back after a return to use</H3>
                    <Text style={st.mid}>{report.comeback.suppressed ? 'Not shown yet' : pct(report.comeback.pct)}</Text>
                    <Small>were checking in sober again within 7 days of reporting a return to use.</Small>
                  </Card>

                  <H2>Recovery activity</H2>
                  {report.engagement.suppressed ? <Card><Small>Shown once at least {report.min_group} people have shared days.</Small></Card> : (
                    <View style={st.grid}>
                      {([
                        [num(report.engagement.checkins_per_week), 'sober check-ins per week'],
                        [pct(report.engagement.kept_pct), 'of days kept (sober plus the day\'s plan)'],
                        [num(report.engagement.meetings_per_week), 'meetings per week'],
                        [pct(report.engagement.plan_pct), 'of planned items done'],
                        [report.engagement.med_suppressed ? '—' : pct(report.engagement.med_pct), 'of medication doses taken'],
                        [pct(report.seven3_pct), 'have 3 or more people they call'],
                        [num(report.engagement.rides_per_month), 'Not Alone uses per person per month'],
                        [report.engagement.ride_before !== null ? `${report.engagement.ride_before} → ${report.engagement.ride_after}` : '—', 'obsessive thoughts before → after Not Alone (0–10)'],
                      ] as [string, string][]).map(([v, l]) => (
                        <View key={l} style={st.cell}><Text style={st.mid}>{v}</Text><Small>{l}</Small></View>
                      ))}
                    </View>
                  )}

                  <ReportExtras r={report} min={report.min_group} />

                  {report.by_month.length ? (
                    <Card>
                      <H3>Enrolled by discharge month</H3>
                      {report.by_month.map((m) => <T key={m.month} style={{ marginTop: 4 }}>{m.month}: {m.suppressed ? `fewer than ${report.min_group}` : m.n}</T>)}
                    </Card>
                  ) : null}

                  <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                    <Btn kind="pri" label="Download CSV" onPress={exportCsv} testID="p-csv" />
                    {Platform.OS === 'web' ? <Btn kind="ind" label="Print or save as PDF" onPress={() => window.print()} testID="p-print" /> : null}
                    <Btn kind="ghost" label="Refresh" onPress={load} />
                  </View>

                  <H2>How these numbers are made</H2>
                  <Card>
                    <Small muted={false}>
                      Alumni join with your program's code and agree to share. Each day, their phone works out a short summary (checked in sober or
                      not, any return to use they report, meetings, plan items, medication doses ticked off, Not Alone use and ratings, how many
                      people are in their Seven, and treatment appointments scheduled and kept) and sends only that, plus a monthly recovery capital
                      total. Alumni who joined before appointments and recovery capital were added share them only once they agree in the app. Days are counted from discharge. Sobriety is self-reported in the app, not
                      verified by testing. Notes, letters, journals or anything they write are never shared. Names appear only for alumni who choose to share
                      theirs with you (they can stop any time), and any figure resting on fewer than {report.min_group} people is withheld. Anyone who leaves the program has everything they shared deleted.
                    </Small>
                  </Card>
                </View>
              )}

              <H2>Alumni who share their name</H2>
              <Card testID="people">
                <Small>Alumni choose this themselves in the app, and can turn it off any time. Everyone else is only in the totals above.</Small>
                {people.length ? people.map((x) => (
                  <View key={x.member_id} style={st.person} testID="person-row">
                    <View style={{ flex: 1 }}>
                      <B>{x.first_name}</B>
                      <Small>{x.program} · day {x.days_since_discharge} since discharge</Small>
                      <Small muted={false}>
                        {x.last_checkin_d === null ? 'No check-ins shared yet' : x.days_since_discharge - x.last_checkin_d <= 0 ? 'Checked in today' : `Last check-in ${x.days_since_discharge - x.last_checkin_d} day${x.days_since_discharge - x.last_checkin_d === 1 ? '' : 's'} ago`}
                        {` · ${x.checkins_7} of 7 days checked in · ${x.meetings_7} meeting${x.meetings_7 === 1 ? '' : 's'} this week${x.plan_7 !== null ? ` · plan ${x.plan_7}%` : ''}`}
                      </Small>
                      {x.appts_due_30 || x.capital ? <Small>{[x.appts_due_30 ? `Aftercare: ${x.appts_went_30} of ${x.appts_due_30} kept, last 30 days` : '', x.capital ? `Recovery capital ${x.capital} of 60` : '', x.alerts ? 'Asked you to reach out if they go quiet' : ''].filter(Boolean).join(' · ')}</Small> : x.alerts ? <Small>Asked you to reach out if they go quiet</Small> : null}
                      {x.last_return_d !== null ? <Small muted={false} style={{ color: C.coralInk }}>Reported a return to use on day {x.last_return_d}</Small> : null}
                    </View>
                    {manager ? <Btn kind="ghost" mini label="Message" onPress={() => setTo(`m:${x.member_id}`)} /> : null}
                  </View>
                )) : <Small style={{ marginTop: 8 }}>No one has chosen to share their name yet.</Small>}
              </Card>

              <H2>Alumni community</H2>
              <AlumniHub org={org} manager={manager} />

              {manager ? (
                <>
                  <H2>Encouragement: postcards and letters</H2>
                  <Compose org={org} people={people} to={to} setTo={setTo} onSent={loadPeople} />
                </>
              ) : <Small style={{ marginTop: 12 }}>Managers at your center can send messages to alumni.</Small>}
              {sent.length ? (
                <Card testID="sent">
                  <H3>Sent</H3>
                  {sent.map((m) => (
                    <View key={m.id} style={st.person}>
                      <View style={{ flex: 1 }}>
                        <B>{KIND_LABEL[m.purpose]}{m.purpose === 'milestone' && m.open_at_days ? ` (opens at day ${m.open_at_days})` : ''} · to {m.to}</B>
                        <Small>{new Date(m.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })} · {m.recipients} {m.recipients === 1 ? 'person' : 'people'} · signed {m.sender_label}</Small>
                        <T style={{ marginTop: 4 }} numberOfLines={3}>{m.body}</T>
                      </View>
                    </View>
                  ))}
                </Card>
              ) : null}

              <H2>Monthly report by email</H2>
              <MonthlyReports org={org} manager={manager} />

              <H2>Plan suggestions for alumni</H2>
              <PlanLibrary org={org} manager={manager} />

              <H2>Alumni support line</H2>
              <SupportLine org={org} manager={manager} onSaved={loadOrgs} />

              <H2>Discharges</H2>
              <Discharges org={org} manager={manager} onSaved={load} />

              <H2>Enrollment codes</H2>
              <Card>
                <Small>Give alumni the code for their program before discharge. They enter it in Year One: Profile, then "Join with a code".</Small>
                {org.programs.map((p) => (
                  <View key={p.id} style={{ marginTop: 10 }}>
                    <B>{p.name}</B>
                    {p.codes.length ? p.codes.map((c) => <Text key={c} style={st.code} selectable testID="p-code">{c}</Text>) : <Small>No active code. Ask Year One for one.</Small>}
                  </View>
                ))}
              </Card>

              <H2>Your account</H2>
              <Card>
                <Field label="New password (at least 10 characters)" value={pw} onChangeText={setPw} secureTextEntry autoComplete="new-password" />
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Btn kind="ghost" mini label="Change password" style={{ marginTop: 8 }} onPress={async () => {
                    if (pw.length < 10) { toast('Use at least 10 characters.'); return; }
                    const { error } = await supabase.auth.updateUser({ password: pw });
                    toast(error ? "Couldn't change it. Try again." : 'Password changed.');
                    if (!error) setPw('');
                  }} />
                  <Btn kind="ghost" mini label="Sign out" style={{ marginTop: 8 }} onPress={signOut} />
                </View>
              </Card>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    </BrandProvider>
  );
}

const st = StyleSheet.create({
  header: { borderRadius: 22, overflow: 'hidden', padding: 20, marginBottom: 8 },
  logo: { width: 56, height: 56, borderRadius: 12, backgroundColor: '#fff' },
  hName: { fontFamily: F.heavy, fontSize: 24, color: '#fff' },
  hSub: { fontFamily: F.semibold, fontSize: 14, color: 'rgba(255,255,255,0.85)', marginTop: 2 },
  big: { fontFamily: F.heavy, fontSize: 44, color: C.ink },
  mid: { fontFamily: F.heavy, fontSize: 28, color: C.ink },
  tr: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line, alignItems: 'center' },
  th: { borderBottomWidth: 2 },
  td: { flex: 1, fontFamily: F.regular, fontSize: 14, color: C.ink, paddingRight: 6 },
  thT: { fontFamily: F.bold, fontSize: 12, color: C.soft },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  cell: { flexGrow: 1, flexBasis: 200, backgroundColor: C.paper, borderRadius: 18, padding: 14 },
  code: { fontFamily: F.heavy, fontSize: 22, letterSpacing: 3, color: C.ink, marginTop: 4 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
});
