import React, { useEffect, useState } from 'react';
import { Image, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Check, Choice, Field, H3, Small, T } from '../components/ui';
import { diffDays, fmtLong, parseUS } from '../domain/dates';
import { logoUrl } from '../lib/brand';
import { AlumniSheet } from './Alumni';
import { useOrg } from '../lib/org';
import { useLoaded } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C, F } from '../lib/theme';

export const SHARED = [
  'Whether you checked in sober each day, and any return to use you report',
  'Days kept, meetings, and how much of your plan you did',
  'Medication doses ticked off (not the medication names)',
  'How often you used Ride it out, and how strong obsessive thoughts were before and after (0 to 10)',
  'How many people are in your Seven (not who they are)',
];
export const NEVER = [
  'Your name, email or anything that identifies you',
  'Your journal, letters, "What my experience shows me", weekly reviews or notes',
  'Names or numbers of anyone in your Seven, or anyone who sends you messages',
  'Pass it on notes, location, or anything you write',
];

/** Join a treatment program with the code it gave you. Consent is explicit, and leaving is one tap. */
export function JoinProgramSheet({ code: code0 = '' }: { code?: string }) {
  const { today, toast, closeSheet } = useLoaded();
  const { join } = useOrg();
  const [code, setCode] = useState(code0);
  const [when, setWhen] = useState<'done' | 'later'>('done');
  const [date, setDate] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const go = async () => {
    setErr('');
    const d = parseUS(date.trim());
    if (!/^[A-Za-z0-9]{6,12}$/.test(code.trim())) { setErr('Enter the code your program gave you.'); return; }
    if (!d) { setErr('Add your discharge date, like 03/14/2026.'); return; }
    if (when === 'done' && diffDays(d, today) < 0) { setErr('That date is in the future. Choose "Not yet" if you are still in treatment.'); return; }
    if (!agree) { setErr('Tick the box to agree, or close this to stay on your own.'); return; }
    setBusy(true);
    try {
      const o = await join(code, d);
      toast(`You've joined ${o.short_name || o.name}.`);
      closeSheet();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't join right now.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet testID="join-program">
      <SheetTitle kicker="Your treatment program" title="Join with your program's code" />
      <Small>Your center may ask you to join so it can see how its alumni are doing as a group, and improve its care. It's your choice.</Small>
      <Field label="Program code" value={code} onChangeText={(v) => setCode(v.toUpperCase())} autoCapitalize="characters" maxLength={12} testID="program-code" />
      <Choice label="Have you finished treatment there?" options={[['done', 'Yes, I was discharged'], ['later', 'Not yet']]} value={when} onChange={setWhen} />
      <Field label={when === 'done' ? 'Discharge date' : 'Expected discharge date'} placeholder="MM/DD/YYYY" value={date} onChangeText={setDate} maxLength={10} testID="program-date" />
      <Card>
        <H3>What your center will see</H3>
        <Small>Only totals for groups of 11 or more people, so no one can be picked out. Counted from your discharge date:</Small>
        {SHARED.map((x) => <T key={x} style={{ marginTop: 4, fontSize: 15 }}>• {x}</T>)}
        <H3 style={{ marginTop: 12 }}>What it never sees</H3>
        {NEVER.map((x) => <T key={x} style={{ marginTop: 4, fontSize: 15 }}>• {x}</T>)}
        <Small style={{ marginTop: 10 }}>You start anonymous. You can choose later, in your Profile, to let the program see you by name. Your program may send messages of support to all its alumni; they arrive like messages from your people. Nothing is shared before your discharge date. If you leave the program, everything that was shared is deleted.</Small>
      </Card>
      <Check label="I agree to share these totals with my program" sub="You can see exactly what's shared, and leave, any time in your Profile." value={agree} onChange={setAgree} testID="program-agree" />
      {err ? <Small muted={false} style={{ color: C.coralInk, marginTop: 8 }} testID="program-err">{err}</Small> : null}
      <Btn kind="pri" label={busy ? 'One moment…' : 'Join'} disabled={busy} onPress={go} testID="program-join" />
    </Sheet>
  );
}

/** Exactly what the center's reports are built from, for this person: their own last 30 days of summaries. */
export function CenterSeesSheet() {
  const { org } = useOrg();
  const [rows, setRows] = useState<{ d: number; checked_in: boolean; lapse: boolean; kept: boolean; meetings: number; plan_due: number; plan_done: number; doses_due: number; doses_taken: number; rides: number; ride_before: number | null; ride_after: number | null; seven: number }[] | null>(null);
  useEffect(() => {
    if (!org) return;
    supabase.from('member_days').select('*').eq('member_id', org.member_id).order('d', { ascending: false }).limit(30)
      .then(({ data }) => setRows((data as typeof rows) || []), () => setRows([]));
  }, [org]);
  if (!org) return null;
  const sum = (k: 'meetings' | 'plan_due' | 'plan_done' | 'doses_due' | 'doses_taken' | 'rides') => (rows || []).reduce((t, r) => t + r[k], 0);
  return (
    <Sheet testID="center-sees">
      <SheetTitle kicker={org.short_name || org.name} title="What your center sees" />
      <Small>
        {org.identified
          ? `You've chosen to let ${org.short_name || org.name} see you by name, so its staff can see these numbers with your first name, as well as in its group totals.`
          : `These are the numbers from your phone that go into ${org.short_name || org.name}'s reports, combined with at least 10 other people's. Nobody there can see them on their own.`}
      </Small>
      <Card>
        <H3>Your last {rows?.length ?? 0} days shared</H3>
        {rows === null ? <Small>Loading…</Small> : rows.length ? (
          <>
            <T style={{ marginTop: 4 }}>• Sober check-ins: {rows.filter((r) => r.checked_in).length}</T>
            <T style={{ marginTop: 4 }}>• Days kept: {rows.filter((r) => r.kept).length}</T>
            <T style={{ marginTop: 4 }}>• Return to use reported: {rows.filter((r) => r.lapse).length ? 'yes' : 'no'}</T>
            <T style={{ marginTop: 4 }}>• Meetings: {sum('meetings')}</T>
            <T style={{ marginTop: 4 }}>• Plan items done: {sum('plan_done')} of {sum('plan_due')}</T>
            {sum('doses_due') ? <T style={{ marginTop: 4 }}>• Doses ticked off: {sum('doses_taken')} of {sum('doses_due')}</T> : null}
            <T style={{ marginTop: 4 }}>• Times you used Ride it out: {sum('rides')}</T>
            <T style={{ marginTop: 4 }}>• People in your Seven: {rows[0].seven}</T>
          </>
        ) : <Small>Nothing yet. Sharing starts on your discharge date, {fmtLong(org.discharged_on)}.</Small>}
      </Card>
      <Card>
        <H3>Never shared</H3>
        {NEVER.map((x) => <T key={x} style={{ marginTop: 4, fontSize: 15 }}>• {x}</T>)}
      </Card>
    </Sheet>
  );
}

/** In Profile: the program the person joined, or a way to join one. */
export function ProgramSection() {
  const { openSheet, toast, today } = useLoaded();
  const { org, leave, setIdentified } = useOrg();
  const [confirm, setConfirm] = useState(false);
  const [askName, setAskName] = useState(false);
  if (!org) {
    return (
      <Card testID="program-none">
        <H3>Joining from a treatment program?</H3>
        <Small>If your center gave you a code, join here. It sees only group totals, never you.</Small>
        <Btn kind="ghost" mini label="Join with a code" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<JoinProgramSheet />)} testID="program-open" />
      </Card>
    );
  }
  const logo = logoUrl(org.logo_path);
  return (
    <Card testID="program-card">
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {logo ? <Image source={{ uri: logo }} style={{ width: 44, height: 44, borderRadius: 10 }} resizeMode="contain" accessibilityIgnoresInvertColors /> : null}
        <View style={{ flex: 1 }}>
          <B>{org.name}</B>
          <Small>{org.program} · {diffDays(org.discharged_on, today) >= 0 ? 'discharged' : 'discharge'} {fmtLong(org.discharged_on)}</Small>
        </View>
      </View>
      <View style={{ marginTop: 10 }} testID="identity">
        <B>{org.identified ? `${org.short_name || org.name} can see you by name` : "You're anonymous to your program"}</B>
        <Small>
          {org.identified
            ? 'Its staff see your first name and the same daily numbers as the group totals, and can send you messages directly. Never your journal, letters, notes or anything you write.'
            : "Its staff see only group totals. You still get the messages it sends to all its alumni, without anyone knowing who you are."}
        </Small>
        {askName ? (
          <View style={{ marginTop: 8 }}>
            <T style={{ fontFamily: F.semibold }}>Let {org.short_name || org.name} see your first name and your progress? You can turn this off any time, and it stops straight away.</T>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
              <Btn kind="ghost" mini label="Stay anonymous" onPress={() => setAskName(false)} />
              <Btn kind="ind" mini label="Share my name" testID="identity-on-confirm" onPress={async () => {
                try { await setIdentified(true); setAskName(false); toast(`${org.short_name || org.name} can now see you by name.`); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't change that."); }
              }} />
            </View>
          </View>
        ) : (
          <Btn kind="ghost" mini label={org.identified ? 'Go back to anonymous' : 'Let my program see me by name'} style={{ marginTop: 8, alignSelf: 'flex-start' }} testID="identity-toggle"
            onPress={async () => {
              if (!org.identified) { setAskName(true); return; }
              try { await setIdentified(false); toast("You're anonymous again. Staff no longer see you by name."); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't change that."); }
            }} />
        )}
      </View>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn kind="ind" mini label="Alumni community" style={{ marginTop: 10 }} onPress={() => openSheet(<AlumniSheet />)} testID="alumni-open" />
        <Btn kind="ghost" mini label="What my center sees" style={{ marginTop: 10 }} onPress={() => openSheet(<CenterSeesSheet />)} testID="center-sees-open" />
      </View>
      {confirm ? (
        <View style={{ marginTop: 10 }}>
          <T style={{ fontFamily: F.semibold }}>Leave {org.short_name || org.name}'s program? Everything that was shared is deleted, nothing more is sent, and its messages that haven't reached you yet stop. Messages you already have stay yours.</T>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
            <Btn kind="ghost" mini label="Keep sharing" onPress={() => setConfirm(false)} />
            <Btn kind="pri" mini label="Leave and delete" testID="program-leave-confirm" onPress={async () => {
              try { await leave(); toast('You left the program. What was shared is deleted.'); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't leave right now."); }
            }} />
          </View>
        </View>
      ) : <Btn kind="ghost" mini label="Leave the program" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => setConfirm(true)} testID="program-leave" />}
    </Card>
  );
}

/** A code entered during onboarding, waiting for the app to open so the join sheet can show. */
export const pendingProgram: { code: string | null } = { code: null };
