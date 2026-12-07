import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';
import { deleteAccount } from '../lib/remote';
import { saveFile } from '../lib/share';
import { privacyUrl, standardsUrl, SUPPORT_EMAIL } from '../lib/config';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Card, Btn, Check, Choice, Field, H2, LinkBtn, Small } from '../components/ui';
import { diffDays, fmtUS, parseUS, tfmt, tmin } from '../domain/dates';
import { MATTERS, PATHS, TONES } from '../domain/postcards';
import { NKINDS, notifsFor } from '../domain/reminders';
import { NaloxoneQuestion } from './Weekly';
import { ProgramSection } from './Program';
import { PlusSheet, usePlusActive } from './Plus';
import { usePlus } from '../lib/plus';
import * as D from '../domain/state';
import type { NotifPrefs, Profile, RecoveryPath, Tone } from '../domain/types';
import { askForNotifications, sendTestNotification } from '../lib/notify';
import { useLoaded } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C } from '../lib/theme';

export function ProfileFields({ P, set }: { P: Profile; set: (p: Profile) => void }) {
  const up = (k: Partial<Profile>) => set({ ...P, ...k });
  return (
    <>
      <Field label="First name" value={P.name} onChangeText={(v) => up({ name: v })} maxLength={40} autoComplete="given-name" testID="pf-name" />
      <Choice label="Your recovery path" options={PATHS as [RecoveryPath, string][]} value={P.path} onChange={(v) => up({ path: v })} />
      <Check label="I take medication for my recovery" sub="Medication taken as prescribed is recovery." value={P.meds} onChange={(v) => up({ meds: v })} />
      <Small style={{ marginTop: 10 }}>What matters to you</Small>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {MATTERS.map(([k, l]) => (
          <View key={k} style={{ width: '50%' }}>
            <Check label={l} value={P.matters.includes(k)} onChange={(v) => up({ matters: v ? [...P.matters, k] : P.matters.filter((x) => x !== k) })} />
          </View>
        ))}
      </View>
      <Field label="A child's name (optional)" value={P.kid} onChangeText={(v) => up({ kid: v })} maxLength={30} />
      <Field label="A pet's name (optional)" value={P.pet} onChangeText={(v) => up({ pet: v })} maxLength={30} />
      <Field label="I'm staying sober for…" placeholder="being there for my kids" value={P.why} onChangeText={(v) => up({ why: v })} maxLength={60} />
      <Choice label="How you like to be encouraged" options={TONES as [Tone, string][]} value={P.tone} onChange={(v) => up({ tone: v })} />
    </>
  );
}

export function RegionField({ P, set }: { P: Profile; set: (p: Profile) => void }) {
  return (
    <Field
      label="Where you live: state, or country outside the US (optional)"
      placeholder="Ohio"
      value={P.region}
      onChangeText={(v) => set({ ...P, region: v })}
      maxLength={40}
      hint="Only shown on notes you choose to sign, and never your city."
    />
  );
}

export function ProfileSheet() {
  const app = useLoaded();
  const { state: s, today, setState, toast, closeSheet, openSheet, signOut, session } = app;
  const [P, setP] = useState(s.profile);
  const canFixDate = diffDays(s.startDate, today) <= 3 && s.runs.length === 0;
  const router = useRouter();
  const [staff, setStaff] = useState(false);
  useEffect(() => {
    supabase.rpc('is_moderator').then(({ data }) => setStaff(data === true), () => setStaff(false));
  }, []);
  const [date, setDate] = useState(fmtUS(s.soberDate));
  return (
    <Sheet testID="profile">
      <SheetTitle kicker="Your profile" title="So postcards fit your life" />
      <Small>Only you see this. It shapes which Year One messages reach you.</Small>
      <ProfileFields P={P} set={setP} />
      <RegionField P={P} set={setP} />
      <NaloxoneQuestion P={P} set={setP} />
      <PlusRow />
      <ProgramSection />
      <Choice
        label="Postcards come from"
        options={[['1', 'My people, people further along, and Year One'], ['0', 'People further along and Year One']]}
        value={P.people ? '1' : '0'}
        onChange={(v) => setP({ ...P, people: v === '1' })}
      />
      {canFixDate ? (
        <Field label="Sober date (you can correct it in your first few days)" value={date} onChangeText={setDate} placeholder="MM/DD/YYYY" maxLength={10} />
      ) : null}
      <Btn
        kind="pri"
        label="Save profile"
        testID="pf-save"
        onPress={() => {
          if (!P.name.trim()) { toast('Add your first name.'); return; }
          let soberDate = s.soberDate;
          if (canFixDate) {
            const d = parseUS(date);
            if (!d || diffDays(d, today) < 0) { toast('Use a real date, today or earlier, like 03/14/2026.'); return; }
            soberDate = d;
          }
          setState(D.update(s, (n) => {
            n.profile = { ...P, name: P.name.trim(), kid: P.kid.trim(), pet: P.pet.trim(), why: P.why.trim(), region: P.region.trim() };
            if (soberDate !== n.soberDate) { n.soberDate = soberDate; D.backfill(n); }
          }));
          closeSheet();
          toast('Profile saved. Your next postcard will fit it.');
        }}
      />
      {staff ? <Btn kind="ind" label="Admin portal" onPress={() => { app.closeAll(); router.push('/admin'); }} testID="admin-portal" /> : null}
      <H2>Settings</H2>
      <Btn kind="ghost" label="Reminders and notifications" onPress={() => openSheet(<RemindersSheet />)} />
      <Btn
        kind="ghost"
        label="Download a copy of my data"
        onPress={() => saveFile(`year-one-${today}.json`, JSON.stringify(s, null, 1)).then((r) => { if (r === 'failed') toast("Couldn't save the file on this device."); })}
      />
      <Small style={{ marginTop: 10 }}>Signed in as {session?.user.email}. Your data is yours: it's private to your account, and you can download it any time.</Small>
      <Btn kind="ghost" label="Sign out" onPress={signOut} testID="sign-out" />
      <Btn kind="ghost" label="Delete my account" onPress={() => openSheet(<DeleteAccountSheet />)} />
      <LinkBtn label="Privacy policy" onPress={() => Linking.openURL(privacyUrl()).catch(() => {})} />
      <LinkBtn label="Community Standards" onPress={() => Linking.openURL(standardsUrl()).catch(() => {})} />
      <Small>Questions, or something to report? Email {SUPPORT_EMAIL} and a person will answer.</Small>
    </Sheet>
  );
}

function DeleteAccountSheet() {
  const { closeSheet, toast, forget } = useLoaded();
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <Sheet>
      <SheetTitle kicker="Delete my account" title="This removes everything, for good" />
      <Small muted={false}>Your wall, check-ins, plan, letters, journal, and every message your people sent you are deleted from our servers. Notes you passed on are removed too. This can't be undone. You may want to download a copy of your data first.</Small>
      <Field label='Type DELETE to confirm' value={typed} onChangeText={setTyped} autoCapitalize="characters" maxLength={10} />
      <Btn
        kind="ind"
        label={busy ? 'Deleting…' : 'Delete my account and data'}
        disabled={typed.trim().toUpperCase() !== 'DELETE' || busy}
        onPress={async () => {
          setBusy(true);
          try {
            await deleteAccount();
            await forget();
            await supabase.auth.signOut();
          } catch (e) {
            toast(e instanceof Error ? e.message : "Couldn't delete your account.");
            setBusy(false);
          }
        }}
      />
      <Btn kind="ghost" label="Keep my account" onPress={closeSheet} />
    </Sheet>
  );
}

export function RemindersSheet() {
  const { state: s, today, update, toast, closeSheet } = useLoaded();
  const [N, setN] = useState<NotifPrefs>(s.notif);
  const [t, setT] = useState({ m: s.notif.morning, e: s.notif.evening, qs: s.notif.quietStart, qe: s.notif.quietEnd });
  const preview = notifsFor({ ...s, notif: N }, today);
  const name = s.profile.name.trim() || 'friend';
  return (
    <Sheet testID="reminders">
      <SheetTitle kicker="Reminders" title="Notifications that help, not nag" />
      <Small>At most four a day, plus any dose times you set. Never a guilt trip, never a streak threat.</Small>
      <Check label="Reminders on" value={N.on} onChange={(v) => setN({ ...N, on: v })} />
      <Check
        label="Keep my lock screen private"
        sub={`Recommended. Shows "Good morning, ${name}. Today's plan is ready." instead of anything about recovery.`}
        value={N.discreet}
        onChange={(v) => setN({ ...N, discreet: v })}
      />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Morning" value={t.m} onChangeText={(v) => setT({ ...t, m: v })} maxLength={8} /></View>
        <View style={{ flex: 1 }}><Field label="Evening" value={t.e} onChangeText={(v) => setT({ ...t, e: v })} maxLength={8} /></View>
      </View>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}><Field label="Quiet from" value={t.qs} onChangeText={(v) => setT({ ...t, qs: v })} maxLength={8} /></View>
        <View style={{ flex: 1 }}><Field label="Quiet until" value={t.qe} onChangeText={(v) => setT({ ...t, qe: v })} maxLength={8} /></View>
      </View>
      <H2>What to remind me about</H2>
      {NKINDS.map(([k, l, d]) => (
        <Check key={k} label={l} sub={d} value={N.k[k]} onChange={(v) => setN({ ...N, k: { ...N.k, [k]: v } })} />
      ))}
      <H2>Today</H2>
      {preview.length ? preview.map((x) => <Small key={`${x.v}${x.kind}${x.body}`} muted={false}><Small muted={false} style={{ fontWeight: '700' }}>{x.t}</Small>  {x.body}</Small>)
        : <Small>Nothing scheduled today.</Small>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Btn
          kind="pri"
          label="Save"
          style={{ flex: 1 }}
          testID="nf-save"
          onPress={async () => {
            const vals = [t.m, t.e, t.qs, t.qe].map(tmin);
            if (vals.some((v) => v === null)) { toast('Use times like 8:00 am or 9:30 pm.'); return; }
            const [m, e, qs, qe] = vals as number[];
            // Ask first, so the reminders are scheduled with permission already in place.
            if (N.on) await askForNotifications().catch(() => false);
            update((cur) => D.update(cur, (n) => { n.notif = { ...N, morning: tfmt(m), evening: tfmt(e), quietStart: tfmt(qs), quietEnd: tfmt(qe) }; }));
            closeSheet();
            toast('Reminders saved.');
          }}
        />
        <Btn kind="ghost" label="Send me a test" style={{ flex: 1 }} onPress={async () => {
          const ok = await sendTestNotification();
          toast(ok ? 'Test on its way.' : 'Notifications work in the phone app once you allow them.');
        }} />
      </View>
      <Small style={{ marginTop: 10, color: C.soft }}>Reminders are scheduled on this phone. No reminders on a day you report a return to use.</Small>
    </Sheet>
  );
}

/** In Profile: Plus, whether the person has it or not (no prompts anywhere near hard moments). */
function plusLine(source: string | null, expires: string | null) {
  const until = expires ? new Date(expires).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  if (source === 'apple') return 'Active. Thank you for supporting Year One.';
  if (source === 'grant') return until ? `On us until ${until}.` : 'On us.';
  return 'Included with your treatment program.';
}

function PlusRow() {
  const { openSheet } = useLoaded();
  const active = usePlusActive();
  const plus = usePlus();
  return (
    <Card testID="plus-row">
      <B>Year One Plus</B>
      <Small>{active ? plusLine(plus.status.source, plus.status.expires_at) : 'Your plan by stage, the calendar, weekly reviews, monthly recovery capital, sleep and a sponsor or coach view.'}</Small>
      <Btn kind="ghost" mini label={active ? 'Details' : 'See Plus'} style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<PlusSheet />)} testID="plus-open" />
    </Card>
  );
}
