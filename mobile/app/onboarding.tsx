import React, { useState } from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Btn, Check, Choice, Field, H1, LinkBtn, Screen, Small, T } from '../src/components/ui';
import { addDays, diffDays, fmtLong, parseUS } from '../src/domain/dates';
import { MATTERS, PATHS, TONES } from '../src/domain/postcards';
import * as D from '../src/domain/state';
import type { Profile, RecoveryPath, Tone } from '../src/domain/types';
import { askForNotifications } from '../src/lib/notify';
import { useApp } from '../src/lib/store';
import { C } from '../src/lib/theme';
import { RegionField } from '../src/sheets/Settings';

export default function Onboarding() {
  const { today, setState, signOut } = useApp();
  const [step, setStep] = useState(0);
  const [P, setP] = useState<Profile>({ ...D.PROFILE_DEFAULT });
  const [when, setWhen] = useState<'today' | 'yesterday' | 'other'>('today');
  const [other, setOther] = useState('');
  const [err, setErr] = useState('');
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);
  const up = (k: Partial<Profile>) => setP({ ...P, ...k });
  const soberDate = when === 'today' ? today : when === 'yesterday' ? addDays(today, -1) : parseUS(other);
  const next = () => {
    setErr('');
    if (step === 0 && !P.name.trim()) { setErr('Add your first name. It only shows to you, and on notes you choose to sign.'); return; }
    if (step === 1 && (!soberDate || diffDays(soberDate, today) < 0)) { setErr('Use a real date, today or earlier, like 03/14/2026.'); return; }
    setStep(step + 1);
  };
  const finish = async () => {
    if (!soberDate || busy) return;
    setBusy(true);
    if (notify) await askForNotifications().catch(() => false);
    const profile = { ...P, name: P.name.trim(), kid: P.kid.trim(), pet: P.pet.trim(), why: P.why.trim(), region: P.region.trim() };
    const s = D.createInitialState({ profile, soberDate, today });
    setState(D.update(s, (n) => { n.notif.on = notify; }));
  };
  const ds = soberDate ? Math.max(0, diffDays(soberDate, today) + 1) : 0;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen testID="onboarding">
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }} accessibilityLabel={`Step ${step + 1} of 5`}>
          {[0, 1, 2, 3, 4].map((k) => <View key={k} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: k <= step ? C.coral : C.line }} />)}
        </View>
        {step === 0 ? (
          <>
            <H1>Welcome to Year One</H1>
            <T>This is your app, built around one goal: a year of continuous sobriety, one honest day at a time. Every sober check-in lays a brick on your wall.</T>
            <Field label="Your first name" value={P.name} onChangeText={(v) => up({ name: v })} maxLength={40} autoComplete="given-name" testID="ob-name" />
          </>
        ) : null}
        {step === 1 ? (
          <>
            <H1>When did this stretch start?</H1>
            <T>Your sober date is your first day sober. You can correct it in your first few days.</T>
            <Choice options={[['today', 'Today'], ['yesterday', 'Yesterday'], ['other', 'Another date']]} value={when} onChange={setWhen} />
            {when === 'other' ? <Field label="Sober date" placeholder="MM/DD/YYYY" value={other} onChangeText={setOther} maxLength={10} testID="ob-date" /> : null}
            {soberDate && diffDays(soberDate, today) >= 0 ? <Small style={{ marginTop: 10 }}>Sober since {fmtLong(soberDate)}. Today is day {ds}.</Small> : null}
          </>
        ) : null}
        {step === 2 ? (
          <>
            <H1>Your recovery path</H1>
            <T>It shapes the messages Year One writes for you. Any path, or none yet, is welcome.</T>
            <Choice options={PATHS as [RecoveryPath, string][]} value={P.path} onChange={(v) => up({ path: v })} />
            <Check label="I take medication for my recovery" sub="Medication taken as prescribed is recovery." value={P.meds} onChange={(v) => up({ meds: v })} />
          </>
        ) : null}
        {step === 3 ? (
          <>
            <H1>What matters to you</H1>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {MATTERS.map(([k, l]) => (
                <View key={k} style={{ width: '50%' }}>
                  <Check label={l} value={P.matters.includes(k)} onChange={(v) => up({ matters: v ? [...P.matters, k] : P.matters.filter((x) => x !== k) })} />
                </View>
              ))}
            </View>
            <Field label="I'm staying sober for… (optional)" placeholder="being there for my kids" value={P.why} onChangeText={(v) => up({ why: v })} maxLength={60} />
            <Field label="A child's name (optional)" value={P.kid} onChangeText={(v) => up({ kid: v })} maxLength={30} />
            <Field label="A pet's name (optional)" value={P.pet} onChangeText={(v) => up({ pet: v })} maxLength={30} />
            <Choice label="How you like to be encouraged" options={TONES as [Tone, string][]} value={P.tone} onChange={(v) => up({ tone: v })} />
          </>
        ) : null}
        {step === 4 ? (
          <>
            <H1>Almost there</H1>
            <Choice
              label="Postcards come from"
              options={[['1', 'My people, people further along, and Year One'], ['0', 'People further along and Year One']]}
              value={P.people ? '1' : '0'}
              onChange={(v) => up({ people: v === '1' })}
            />
            <Small style={{ marginTop: 6 }}>No support system yet? That's fine. Year One and people further along in recovery have you covered, and you can invite people any time.</Small>
            <RegionField P={P} set={setP} />
            <Check label="Send me gentle reminders" sub="At most four a day, private on the lock screen, never a guilt trip." value={notify} onChange={setNotify} />
          </>
        ) : null}
        {err ? <Small style={{ marginTop: 10, color: C.coralInk }} muted={false}>{err}</Small> : null}
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 8 }}>
          {step > 0 ? <Btn kind="ghost" label="Back" onPress={() => setStep(step - 1)} style={{ flex: 1 }} /> : null}
          <Btn kind="pri" disabled={busy} label={step === 4 ? 'Start building' : 'Next'} onPress={step === 4 ? finish : next} style={{ flex: 2 }} testID="ob-next" />
        </View>
        <LinkBtn label="Sign out" onPress={signOut} style={{ marginTop: 18 }} />
        <Small style={{ marginTop: 10 }}>In crisis? Call or text 988, any time. In danger right now: 911.</Small>
      </Screen>
    </SafeAreaView>
  );
}
