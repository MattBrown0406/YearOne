import { LinearGradient } from 'expo-linear-gradient';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Platform, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Btn, Card, Choice, Field, H1, H2, H3, Seg, Small, T } from '../src/components/ui';
import { addDays, today as todayStr, type DateStr } from '../src/domain/dates';
import { BrandProvider, brandFrom } from '../src/lib/brand';
import { useApp } from '../src/lib/store';
import { supabase } from '../src/lib/supabase';
import { C, F } from '../src/lib/theme';

/**
 * The partner portal: outcome reports for treatment center staff. Totals only, for groups of 11 or more; the
 * database withholds anything smaller, so nothing here can point to one person.
 */
type StaffOrg = {
  id: string; name: string; short_name: string; color_primary: string; color_accent: string; logo_path: string | null; role: string;
  programs: { id: string; name: string; codes: string[] }[];
};
type Pct = number | null;
type Report = {
  min_group: number; cohort: number; cohort_suppressed: boolean;
  by_month: { month: string; n: number | null; suppressed: boolean }[];
  milestones: { day: number; eligible: number | null; suppressed: boolean; active: Pct; sober: Pct; returned: Pct; lost: Pct }[];
  comeback: { n: number | null; suppressed: boolean; pct: Pct };
  engagement: {
    members: number | null; suppressed: boolean; checkins_per_week: number | null; kept_pct: Pct; meetings_per_week: number | null;
    plan_pct: Pct; med_pct: Pct; med_suppressed: boolean; rides_per_month: number | null; ride_before: number | null; ride_after: number | null;
  };
  seven3_pct: Pct;
};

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
  rows.push(['People enrolled', r.cohort_suppressed ? `fewer than ${r.min_group}` : r.cohort]);
  rows.push([]);
  rows.push(['Days since discharge', 'People', 'Still checking in (%)', 'Self-reported continuous sobriety (%)', 'Reported a return to use (%)', 'Lost to follow-up (%)']);
  r.milestones.forEach((m) => rows.push([MS_LABEL[m.day], m.suppressed ? `fewer than ${r.min_group}` : num(m.eligible), pct(m.active), pct(m.sober), pct(m.returned), pct(m.lost)]));
  rows.push([]);
  rows.push(['Came back within 7 days of a return to use (%)', r.comeback.suppressed ? 'withheld' : pct(r.comeback.pct)]);
  const e = r.engagement;
  rows.push(['Check-ins per week', num(e.checkins_per_week)], ['Days kept (%)', pct(e.kept_pct)], ['Meetings per week', num(e.meetings_per_week)],
    ['Plan done (%)', pct(e.plan_pct)], ['Medication doses taken (%)', e.med_suppressed ? 'withheld' : pct(e.med_pct)],
    ['Ride it out uses per member per month', num(e.rides_per_month)], ['Obsessive thoughts before Ride it out (0-10)', num(e.ride_before)],
    ['Obsessive thoughts after Ride it out (0-10)', num(e.ride_after)], ['3 or more people in their Seven (%)', pct(r.seven3_pct)]);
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

  useEffect(() => {
    if (!session) { setOrgs(null); return; }
    supabase.rpc('my_staff_orgs').then(({ data, error }) => {
      if (error) { setErr("Couldn't load your centers."); setOrgs([]); return; }
      const list = (data as StaffOrg[]) || [];
      setOrgs(list);
      if (list[0]) setOrgId((cur) => cur || list[0].id);
    });
  }, [session]);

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

              {!report ? <Small style={{ marginTop: 14 }}>Loading the report…</Small> : (
                <View testID="report">
                  <Card>
                    <Text style={st.big} testID="cohort">{report.cohort_suppressed ? `Fewer than ${report.min_group}` : report.cohort}</Text>
                    <Small>alumni enrolled ({programName.toLowerCase()}, {windowLabel.toLowerCase()})</Small>
                    {report.cohort_suppressed ? <Small style={{ marginTop: 6 }}>Reports appear once at least {report.min_group} people are enrolled, so no one can be identified.</Small> : null}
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
                        [num(report.engagement.rides_per_month), 'Ride it out uses per person per month'],
                        [report.engagement.ride_before !== null ? `${report.engagement.ride_before} → ${report.engagement.ride_after}` : '—', 'obsessive thoughts before → after Ride it out (0–10)'],
                      ] as [string, string][]).map(([v, l]) => (
                        <View key={l} style={st.cell}><Text style={st.mid}>{v}</Text><Small>{l}</Small></View>
                      ))}
                    </View>
                  )}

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
                      not, any return to use they report, meetings, plan items, medication doses ticked off, Ride it out use and ratings, and how many
                      people are in their Seven) and sends only that. Days are counted from discharge. Sobriety is self-reported in the app, not
                      verified by testing. Nobody's name, notes or anything they wrote is ever shared, and any figure resting on fewer than {report.min_group} people
                      is withheld. Anyone who leaves the program has everything they shared deleted.
                    </Small>
                  </Card>
                </View>
              )}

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
});
