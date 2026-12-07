import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Sheet, SheetTitle } from '../src/components/Overlays';
import { B, Btn, Card, Check, Choice, Field, H1, H3, Pill, Row, Seg, Small, T } from '../src/components/ui';
import { useApp } from '../src/lib/store';
import { supabase } from '../src/lib/supabase';
import { C, F } from '../src/lib/theme';

type Role = 'admin' | 'moderator' | 'member';
type Tab = 'overview' | 'members' | 'notes' | 'reports' | 'audit' | 'settings' | 'errors';

type Member = {
  id: string; email: string; first_name: string; region: string; joined: string; last_sign_in: string | null;
  role: Role; suspended: boolean; suspend_reason: string; notes_sent: number; open_reports: number; strikes: number;
};
type Note = {
  id: string; author_id: string | null; author_email: string; body: string; signer: string; region: string; days_sober: number;
  status: string; screen_flags: string[]; review_note: string; created_at: string; own: boolean;
};
type Report = {
  note_id: string; body: string; signer: string; region: string; days_sober: number; note_status: string;
  author_id: string | null; author_email: string; author_strikes: number; reasons: Record<string, number>; count: number; last: string;
};
type Audit = { id: number; actor_email: string; action: string; target_email: string; target_note: string | null; detail: Record<string, unknown>; created_at: string };

const REASONS: Record<string, string> = {
  'not-helpful': "Doesn't help anyone stay sober",
  harmful: 'Hurtful or encourages using',
  contact: 'Tries to make contact outside the app',
  other: 'Something else',
};
const ACTIONS: Record<string, string> = {
  grant_admin: 'Made admin', set_role: 'Changed role', suspend: 'Suspended member', restore: 'Restored member',
  delete_member: 'Deleted member', approve_note: 'Approved note', hide_note: 'Hid note',
  reports_dismissed: 'Dismissed reports', reports_actioned: 'Acted on reports', set_setting: 'Changed a setting',
};

/** Call the admin server function. Throws with a readable message. */
async function admin<T>(action: string, params: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase.functions.invoke('admin', { body: { action, ...params } });
  if (error) {
    let msg = 'Something went wrong.';
    try { const j = await (error as { context?: Response }).context?.json(); if (j?.error) msg = j.error; } catch { /* keep default */ }
    throw new Error(msg);
  }
  return data as T;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'never');
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function AdminPortal() {
  const { session, toast, openSheet } = useApp();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const wide = width >= 900;
  const [role, setRole] = useState<Role | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const [busy, setBusy] = useState(false);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [members, setMembers] = useState<Member[]>([]);
  const [q, setQ] = useState('');
  const [notes, setNotes] = useState<Note[]>([]);
  const [noteStatus, setNoteStatus] = useState<'pending' | 'approved' | 'hidden'>('pending');
  const [reports, setReports] = useState<Report[]>([]);
  const [reportStatus, setReportStatus] = useState<'open' | 'dismissed' | 'actioned'>('open');
  const [audit, setAudit] = useState<Audit[]>([]);
  const [threshold, setThreshold] = useState(1);

  useEffect(() => {
    if (!session) return;
    admin<{ role: Role }>('whoami').then((r) => setRole(r.role)).catch(() => setRole('member'));
  }, [session]);

  const load = useCallback(async () => {
    if (!role || role === 'member') return;
    setBusy(true);
    try {
      if (tab === 'overview') setCounts((await admin<{ counts: Record<string, number> }>('overview')).counts);
      if (tab === 'members') setMembers((await admin<{ members: Member[] }>('members', { q })).members);
      if (tab === 'notes') setNotes((await admin<{ notes: Note[] }>('notes', { status: noteStatus })).notes);
      if (tab === 'reports') setReports((await admin<{ reports: Report[] }>('reports', { status: reportStatus })).reports);
      if (tab === 'audit') setAudit((await admin<{ audit: Audit[] }>('audit')).audit);
      if (tab === 'settings' || tab === 'reports') setThreshold((await admin<{ settings: { report_hide_threshold: number } }>('settings')).settings.report_hide_threshold);
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not load.');
    } finally {
      setBusy(false);
    }
  }, [role, tab, q, noteStatus, reportStatus, toast]);

  useEffect(() => { load(); }, [role, tab, noteStatus, reportStatus]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = async (action: string, params: Record<string, unknown>, done: string) => {
    try {
      await admin(action, params);
      toast(done);
      load();
      return true;
    } catch (e) {
      toast(e instanceof Error ? e.message : 'That did not work.');
      return false;
    }
  };

  if (!session) {
    return (
      <Center>
        <H1>Admin portal</H1>
        <Small>Sign in with an admin account first.</Small>
        <Btn kind="pri" label="Sign in" onPress={() => router.replace('/sign-in')} />
      </Center>
    );
  }
  if (role === null) return <Center><Small>Checking your access…</Small></Center>;
  if (role === 'member') {
    return (
      <Center>
        <H1>Admin portal</H1>
        <Small>Your account doesn't have admin access.</Small>
        <Btn kind="ghost" label="Back to the app" onPress={() => router.replace('/(tabs)')} />
      </Center>
    );
  }

  const tabs: [Tab, string][] = role === 'admin'
    ? [['overview', 'Overview'], ['members', 'Members'], ['notes', 'Pass it on'], ['reports', 'Reports'], ['audit', 'Audit log'], ['settings', 'Settings'], ['errors', 'Errors']]
    : [['overview', 'Overview'], ['notes', 'Pass it on'], ['reports', 'Reports']];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.paper }}>
      <ScrollView
        contentContainerStyle={{ padding: wide ? 32 : 16, paddingBottom: 60 }}
        refreshControl={<RefreshControl refreshing={busy} onRefresh={load} />}
        testID="admin"
      >
        <View style={{ maxWidth: 1100, width: '100%', alignSelf: 'center' }}>
          {/* Wraps on phones: the title and both buttons don't fit on one line at iPhone widths. */}
          <Row style={{ flexWrap: 'wrap' }}>
            <View>
              <Small style={{ color: C.coralInk, fontFamily: F.semibold }} muted={false}>Year One · {role === 'admin' ? 'Admin' : 'Moderator'}</Small>
              <H1 style={{ marginTop: 2 }}>Admin portal</H1>
            </View>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Btn kind="ghost" mini label={busy ? 'Loading…' : 'Refresh'} onPress={load} />
              <Btn kind="ghost" mini label="Back to the app" onPress={() => router.replace('/(tabs)')} />
            </View>
          </Row>
          <Seg options={tabs} value={tab} onChange={setTab} />

          {tab === 'overview' ? (
            <>
              <View style={st.grid}>
                {([
                  ['members', 'Members'], ['new_7d', 'New this week'], ['active_7d', 'Signed in this week'], ['suspended', 'Suspended'],
                  ['notes_pending', 'Notes waiting for review'], ['reports_open', 'Open reports'], ['notes_approved', 'Notes approved'],
                  ['contributors', 'Family and friends invited'], ['messages_from_people', 'Messages from people'],
                ] as [string, string][]).map(([k, l]) => (
                  <Card key={k} style={[st.stat, { width: wide ? '31.5%' : '47%' }]}>
                    <Text style={st.num}>{counts[k] ?? '–'}</Text>
                    <Small>{l}</Small>
                  </Card>
                ))}
              </View>
              {(counts.notes_pending ?? 0) > 0 ? <Btn kind="pri" label={`Review ${counts.notes_pending} waiting note${counts.notes_pending === 1 ? '' : 's'}`} onPress={() => setTab('notes')} /> : null}
              {(counts.reports_open ?? 0) > 0 ? <Btn kind="ind" label={`Review ${counts.reports_open} open report${counts.reports_open === 1 ? '' : 's'}`} onPress={() => setTab('reports')} /> : null}
              {role === 'admin' ? <Btn kind="ghost" label="Treatment centers: logos, colors, codes and staff" onPress={() => router.push('/centers')} testID="admin-centers" /> : null}
              <Small style={{ marginTop: 16 }}>
                The portal shows account details only. Nobody here can see a member's check-ins, plan, journal, letters or messages from their people: that stays theirs.
              </Small>
            </>
          ) : null}

          {tab === 'members' ? (
            <>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
                <View style={{ flex: 1 }}><Field label="Search by email or first name" value={q} onChangeText={setQ} onSubmitEditing={load} autoCapitalize="none" testID="admin-q" /></View>
                <Btn kind="ind" mini label="Search" onPress={load} style={{ marginBottom: 1 }} />
              </View>
              <Small style={{ marginTop: 8 }}>{members.length} member{members.length === 1 ? '' : 's'}. Members with open reports are listed first.</Small>
              {members.map((m) => (
                <Pressable key={m.id} accessibilityRole="button" onPress={() => openSheet(<MemberSheet m={m} act={act} />)} style={st.row} testID={`member-${m.email}`}>
                  <View style={{ flex: 1 }}>
                    <B>{m.first_name || '(no name yet)'} <Small>{m.email}</Small></B>
                    <Small>Joined {day(m.joined)} · last sign-in {when(m.last_sign_in)}{m.region ? ` · ${m.region}` : ''} · {m.notes_sent} note{m.notes_sent === 1 ? '' : 's'} passed on</Small>
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                    {m.role !== 'member' ? <Pill label={m.role === 'admin' ? 'Admin' : 'Moderator'} tone="bronze" /> : null}
                    {m.suspended ? <Pill label="Suspended" tone="due" /> : null}
                    {m.strikes ? <Pill label={`${m.strikes} violation${m.strikes === 1 ? '' : 's'}`} tone="due" /> : null}
                    {m.open_reports ? <Pill label={`${m.open_reports} open report${m.open_reports === 1 ? '' : 's'}`} tone="due" /> : null}
                  </View>
                </Pressable>
              ))}
            </>
          ) : null}

          {tab === 'notes' ? (
            <>
              <Seg options={[['pending', 'Waiting for review'], ['approved', 'Approved'], ['hidden', 'Hidden']]} value={noteStatus} onChange={setNoteStatus} />
              <Small style={{ marginTop: 8 }}>
                Approve only notes that would help someone in their first week stay sober. No relapse-is-normal framing, no substances, no contact details, no shaming or jokes. When in doubt, hide it. The writer isn't told. Guidelines: docs/moderation.md.
              </Small>
              {notes.length === 0 && !busy ? <Small style={{ marginTop: 14 }}>Nothing here.</Small> : null}
              {notes.map((n) => (
                <Card key={n.id} testID={`note-${n.id}`}>
                  <T style={{ fontFamily: F.quote, fontStyle: 'italic', fontSize: 18, lineHeight: 26 }}>{n.body}</T>
                  <Small style={{ marginTop: 6 }}>{[n.signer, n.region, `${n.days_sober} days sober`].filter(Boolean).join(' · ')} · sent {when(n.created_at)}</Small>
                  {n.author_email ? <Small>Written by {n.author_email}</Small> : null}
                  {n.screen_flags.length ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                      {n.screen_flags.map((f) => <Pill key={f} label={`Flag: ${f}`} tone="due" />)}
                    </View>
                  ) : null}
                  {n.review_note ? <Small style={{ marginTop: 6 }}>Review note: {n.review_note}</Small> : null}
                  {n.own ? <Small style={{ marginTop: 8 }}>This is your own note. Someone else has to review it.</Small> : (
                    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
                      {n.status !== 'approved' ? <Btn kind="pri" mini label="Approve" onPress={() => act('moderate_note', { id: n.id, status: 'approved' }, 'Approved. It can now reach someone in their first week.')} style={{ marginTop: 8 }} testID="approve" /> : null}
                      {n.status !== 'hidden' ? <Btn kind="ghost" mini label="Hide" onPress={() => act('moderate_note', { id: n.id, status: 'hidden' }, 'Hidden. Nobody will see it.')} style={{ marginTop: 8 }} testID="hide" /> : null}
                    </View>
                  )}
                </Card>
              ))}
            </>
          ) : null}

          {tab === 'reports' ? (
            <>
              <Seg options={[['open', 'Open'], ['actioned', 'Acted on'], ['dismissed', 'Dismissed']]} value={reportStatus} onChange={setReportStatus} />
              <Small style={{ marginTop: 8 }}>Notes that members reported. {threshold === 1 ? 'A single report hides a note right away' : `${threshold} reports from different people hide a note`} until you decide. Change this under Settings.</Small>
              {reports.length === 0 && !busy ? <Small style={{ marginTop: 14 }}>No {reportStatus === 'open' ? 'open ' : ''}reports.</Small> : null}
              {reports.map((r) => (
                <Card key={r.note_id} testID={`report-${r.note_id}`}>
                  <Row style={{ alignItems: 'flex-start' }}>
                    <H3>{r.count} report{r.count === 1 ? '' : 's'}</H3>
                    <Pill label={r.note_status === 'hidden' ? 'Note hidden' : r.note_status === 'approved' ? 'Note visible' : 'Note pending'} tone={r.note_status === 'approved' ? 'due' : 'plain'} />
                  </Row>
                  <T style={{ fontFamily: F.quote, fontStyle: 'italic', fontSize: 18, lineHeight: 26, marginTop: 6 }}>{r.body}</T>
                  <Small style={{ marginTop: 6 }}>{[r.signer, r.region, `${r.days_sober} days sober`].filter(Boolean).join(' · ')}</Small>
                  {r.author_email ? <Small>Written by {r.author_email}{r.author_strikes ? ` · ${r.author_strikes} earlier violation${r.author_strikes === 1 ? '' : 's'}` : ''}</Small> : null}
                  <View style={{ marginTop: 8 }}>
                    {Object.entries(r.reasons).map(([k, n]) => <Small key={k} muted={false}>• {REASONS[k] || k}: {n}</Small>)}
                  </View>
                  <Small style={{ marginTop: 4 }}>Last reported {when(r.last)}</Small>
                  {reportStatus === 'open' ? (
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 4 }}>
                      <Btn kind="pri" mini label="Hide the note" style={{ marginTop: 8 }} testID="hide-reported"
                        onPress={() => act('resolve_reports', { note_id: r.note_id, resolution: 'actioned', hide_note: true }, 'Note hidden and reports closed.')} />
                      <Btn kind="ghost" mini label="Keep the note" style={{ marginTop: 8 }}
                        onPress={() => act('resolve_reports', { note_id: r.note_id, resolution: 'dismissed', restore_note: r.note_status === 'hidden' }, 'Reports dismissed. The note stays.')} />
                      {role === 'admin' && r.author_id ? (
                        <Btn kind="ind" mini label="Act on the writer's account" style={{ marginTop: 8 }} testID="act-writer"
                          onPress={() => openSheet(<MemberSheet m={{ id: r.author_id!, email: r.author_email, first_name: r.signer === 'Anonymous' ? '' : r.signer, region: r.region, joined: '', last_sign_in: null, role: 'member', suspended: false, suspend_reason: '', notes_sent: 0, open_reports: r.count, strikes: r.author_strikes }} act={act} fromReport={r.note_id} />)} />
                      ) : null}
                    </View>
                  ) : null}
                </Card>
              ))}
            </>
          ) : null}

          {tab === 'audit' ? (
            <>
              <Small style={{ marginTop: 10 }}>Every admin and moderator action, newest first.</Small>
              {audit.map((a) => (
                <View key={a.id} style={st.row}>
                  <View style={{ flex: 1 }}>
                    <B>{ACTIONS[a.action] || a.action}{a.target_email ? <Small> · {a.target_email}</Small> : null}</B>
                    <Small>{when(a.created_at)} by {a.actor_email || 'system'}{a.detail && (a.detail as { reason?: string }).reason ? ` · reason: ${(a.detail as { reason?: string }).reason}` : ''}{a.detail && (a.detail as { role?: string }).role ? ` · role: ${(a.detail as { role?: string }).role}` : ''}</Small>
                  </View>
                </View>
              ))}
            </>
          ) : null}

          {tab === 'errors' ? <ErrorsTab /> : null}

          {tab === 'settings' ? (
            <Card>
              <H3>Reports that hide a note</H3>
              <Small>How many members have to report a Pass it on note before it's hidden from everyone and sent to you to decide. At 1, a single report hides it right away.</Small>
              <Row style={{ marginTop: 10 }}>
                <Text style={st.num}>{threshold}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Btn kind="ghost" mini label="−" accessibilityLabel="Fewer reports" disabled={threshold <= 1} onPress={() => setThreshold(Math.max(1, threshold - 1))} />
                  <Btn kind="ghost" mini label="+" accessibilityLabel="More reports" disabled={threshold >= 20} onPress={() => setThreshold(Math.min(20, threshold + 1))} />
                </View>
              </Row>
              <Btn kind="pri" label="Save" onPress={() => act('set_setting', { key: 'report_hide_threshold', value: threshold }, 'Saved.')} />
              <H3 style={{ marginTop: 18 }}>Violations</H3>
              <Small>A first violation suspends the account for 24 hours. When they sign in again they see the message that broke the Community Standards and a warning that a second violation means deletion. You decide each case.</Small>
            </Card>
          ) : null}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

function Center({ children }: { children: React.ReactNode }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.paper, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      <View style={{ maxWidth: 420, width: '100%' }}>{children}</View>
    </SafeAreaView>
  );
}

/** Manage one member: role, suspension, deletion. */
function MemberSheet({ m, act, fromReport }: { m: Member; act: (a: string, p: Record<string, unknown>, done: string) => Promise<boolean>; fromReport?: string }) {
  const { closeSheet } = useApp();
  const [mode, setMode] = useState<'menu' | 'suspend' | 'delete'>('menu');
  const [reason, setReason] = useState('');
  const [hideNotes, setHideNotes] = useState(true);
  const [typed, setTyped] = useState('');
  const [role, setRole] = useState<Role>(m.role);
  const name = m.first_name || m.email;
  const closeReport = async () => { if (fromReport) await act('resolve_reports', { note_id: fromReport, resolution: 'actioned', hide_note: true }, 'Reports closed.'); };
  return (
    <Sheet testID="member-sheet">
      <SheetTitle kicker="Member" title={name} />
      <Small>{m.email}{m.joined ? ` · joined ${day(m.joined)}` : ''}</Small>
      {m.suspended ? <Small muted={false} style={{ color: C.coralInk, marginTop: 6 }}>Suspended{m.suspend_reason ? `: ${m.suspend_reason}` : ''}</Small> : null}
      {m.strikes ? (
        <Card style={{ backgroundColor: C.coralTint }}>
          <B style={{ color: C.coralInk }}>{m.strikes} earlier violation{m.strikes === 1 ? '' : 's'}</B>
          <Small muted={false}>Under the Community Standards, a second violation results in account deletion. You decide.</Small>
        </Card>
      ) : null}
      {mode === 'menu' ? (
        <>
          <Choice label="Role" options={[['member', 'Member'], ['moderator', 'Moderator (reviews notes)'], ['admin', 'Admin']]} value={role} onChange={setRole} />
          {role !== m.role ? <Btn kind="ind" label={`Make ${role}`} onPress={async () => { if (await act('set_role', { user_id: m.id, role }, `Role changed to ${role}.`)) closeSheet(); }} /> : null}
          {m.suspended
            ? <Btn kind="pri" label="Restore their access" onPress={async () => { if (await act('restore', { user_id: m.id }, `${name} can sign in again.`)) closeSheet(); }} />
            : <Btn kind={m.strikes ? 'ghost' : 'ind'} label="Suspend for 24 hours" onPress={() => setMode('suspend')} testID="suspend" />}
          <Btn kind={m.strikes ? 'ind' : 'ghost'} label={m.strikes ? 'Delete their account (second violation)' : 'Delete their account'} onPress={() => setMode('delete')} testID="delete" />
          <Small style={{ marginTop: 12 }}>Suspending blocks sign-in for 24 hours and counts as a violation. When they return, they see the message that broke the standards. Their data is kept. Deleting removes the account and everything in it for good.</Small>
        </>
      ) : null}
      {mode === 'suspend' ? (
        <>
          <Field label="Reason (kept in the audit log)" value={reason} onChangeText={setReason} maxLength={300} multiline testID="reason" />
          <Check label="Also hide every Pass it on note they wrote" value={hideNotes} onChange={setHideNotes} />
          <Btn kind="ind" label="Suspend" testID="confirm-suspend" onPress={async () => {
            if (!reason.trim()) return;
            if (await act('suspend', { user_id: m.id, reason, hide_notes: hideNotes, note_id: fromReport }, `${name} is suspended for 24 hours.`)) { await closeReport(); closeSheet(); }
          }} disabled={!reason.trim()} />
          <Btn kind="ghost" label="Back" onPress={() => setMode('menu')} />
        </>
      ) : null}
      {mode === 'delete' ? (
        <>
          <Small muted={false} style={{ marginTop: 8 }}>This permanently deletes {name}'s account: their wall, plan, letters, journal, messages from their people, and notes they passed on. It can't be undone.</Small>
          <Field label="Reason (kept in the audit log)" value={reason} onChangeText={setReason} maxLength={300} multiline />
          <Field label="Type DELETE to confirm" value={typed} onChangeText={setTyped} autoCapitalize="characters" maxLength={10} testID="typed" />
          <Btn kind="ind" label="Delete account" disabled={typed.trim().toUpperCase() !== 'DELETE' || !reason.trim()} testID="confirm-delete"
            onPress={async () => { if (await act('delete_member', { user_id: m.id, reason }, `${name}'s account is deleted.`)) { await closeReport(); closeSheet(); } }} />
          <Btn kind="ghost" label="Back" onPress={() => setMode('menu')} />
        </>
      ) : null}
    </Sheet>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 4 },
  stat: { paddingVertical: 16 },
  num: { fontFamily: F.heavy, fontSize: 34, color: C.ink },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
});

type CrashGroup = { fingerprint: string; kind: string; message: string; stack: string; screen: string; platform: string; app_version: string; count: number; first_at: string; last_at: string };

/** App errors, grouped. No accounts or personal text: the app scrubs reports before sending them. */
function ErrorsTab() {
  const [list, setList] = useState<CrashGroup[] | null>(null);
  const [open, setOpen] = useState('');
  useEffect(() => { supabase.rpc('admin_crashes').then(({ data }) => setList((data as CrashGroup[]) || []), () => setList([])); }, []);
  if (!list) return <Small style={{ marginTop: 12 }}>Loading…</Small>;
  return (
    <Card testID="errors">
      <Small>Errors from the app in the last 90 days, newest first. Reports never include who it happened to or anything they typed.</Small>
      {list.length ? list.map((g) => (
        <View key={g.fingerprint} style={{ borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 10 }}>
          <B>{g.message}</B>
          <Small>{g.count} time{g.count === 1 ? '' : 's'} · {g.platform} · {g.app_version || 'unknown version'} · last {new Date(g.last_at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Small>
          <Btn kind="ghost" mini label={open === g.fingerprint ? 'Hide details' : 'Details'} style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => setOpen(open === g.fingerprint ? '' : g.fingerprint)} />
          {open === g.fingerprint ? <T selectable style={{ fontSize: 12, marginTop: 6 }}>{g.stack || 'No stack'}</T> : null}
        </View>
      )) : <Small style={{ marginTop: 8 }}>No errors reported.</Small>}
    </Card>
  );
}
