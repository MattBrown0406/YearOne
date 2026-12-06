import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Bar, Btn, Card, Choice, H3, Row, Small, T } from '../components/ui';
import { capitalDue, change, ITEMS, latest, missions, nextCheck, parts, PARTS, SCALE, total, type MissionGo } from '../domain/capital';
import { addDays, fmtShort } from '../domain/dates';
import { hm } from '../domain/sleep';
import * as D from '../domain/state';
import { reviewWeek } from '../domain/weekly';
import { useSleep } from '../lib/health';
import { useLoaded } from '../lib/store';
import { C, F } from '../lib/theme';
import { AppointmentSheet } from './Aftercare';
import { ExperienceSheet } from './Moment';
import { PlanFormSheet, ServiceIdeasSheet } from './PlanForms';
import { RemindersSheet } from './Settings';
import { WeeklyReviewSheet } from './Weekly';

/** Open what a mission (or a plan need) points to. */
export function useGo() {
  const { today, openSheet, replaceSheet, closeAll } = useLoaded();
  const router = useRouter();
  return (go: MissionGo, replace = true) => {
    const open = replace ? replaceSheet : openSheet;
    switch (go) {
      case 'exp': return open(<ExperienceSheet />);
      case 'svc': return open(<ServiceIdeasSheet />);
      case 'home': return open(<PlanFormSheet kind="home" />);
      case 'appt': return open(<AppointmentSheet />);
      case 'review': return open(<WeeklyReviewSheet week={reviewWeek(today)} />);
      case 'sleep': return open(Platform.OS === 'ios' ? <SleepSheet /> : <RemindersSheet />);
      case 'seven': closeAll(); return router.navigate('/(tabs)/seven');
      case 'storms': closeAll(); return router.navigate('/(tabs)/year');
      default: return undefined;
    }
  };
}

/** The house: a roof, walls and a foundation, each filled to its strength. */
export function House({ p }: { p: Record<'foundation' | 'walls' | 'roof', number> }) {
  return (
    <View style={{ marginTop: 10, gap: 8 }} accessible accessibilityLabel={PARTS.map((x) => `${x.label} ${p[x.k]} percent`).join(', ')}>
      {PARTS.map((x) => (
        <View key={x.k}>
          <Row><B>{x.label}</B><Small>{p[x.k]}%</Small></Row>
          <Bar pct={p[x.k]} color={x.k === 'roof' ? C.coral : x.k === 'walls' ? C.violet : C.gold} />
          <Small>{x.sub}</Small>
        </View>
      ))}
    </View>
  );
}

/** The ten questions, one at a time, then the result. */
export function CapitalSheet({ baseline }: { baseline?: boolean }) {
  const { state: s, today, setState, toast } = useLoaded();
  const go = useGo();
  const [a, setA] = useState<(number | null)[]>(Array(10).fill(null));
  const [i, setI] = useState(0);
  const [done, setDone] = useState(false);
  if (done) {
    const c = latest(s);
    if (!c) return null;
    const ch = change(s);
    const ms = missions(c);
    return (
      <Sheet testID="capital-result">
        <SheetTitle kicker="Recovery capital" title={`${total(c)} out of 60`} />
        <Small>{ch === null ? 'Your starting point. Next check in four weeks, so you can see it grow.' : ch > 0 ? `Up ${ch} since your first check. That's real ground gained.` : ch === 0 ? 'The same as your first check. Steady counts.' : `Down ${-ch} since your first check. Worth a look at what changed, and a talk with someone in your Seven.`}</Small>
        <House p={parts(c)} />
        {ms.length ? (
          <>
            <H3 style={{ marginTop: 14 }}>What to build next</H3>
            {ms.map((m) => (
              <Card key={m.item} testID="mission">
                <B>{m.title}</B>
                <Small muted={false}>{m.x}</Small>
                {m.go ? <Btn kind="ghost" mini label={m.cta} style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => go(m.go)} /> : null}
              </Card>
            ))}
          </>
        ) : <Small style={{ marginTop: 12 }}>No weak spots this month. Keep doing what you're doing.</Small>}
      </Sheet>
    );
  }
  const v = a[i];
  const pick = (n: number) => {
    const next = a.slice(); next[i] = n; setA(next);
    if (i < 9) setTimeout(() => setI(i + 1), 150);
  };
  return (
    <Sheet testID="capital">
      <SheetTitle kicker={`Recovery capital · ${i + 1} of 10`} title={i === 0 ? (baseline ? 'Where you\'re starting from' : 'How things stand') : ITEMS[i]} />
      {i === 0 ? <Small>Ten statements. Say how much you agree with each, about life right now. About two minutes. It stays yours{baseline ? '; your program sees only the total, never your answers' : ''}.</Small> : null}
      {i === 0 ? <T style={{ marginTop: 10, fontFamily: F.semibold }}>{ITEMS[0]}</T> : null}
      <Choice options={SCALE} value={(v ?? 0) as number} onChange={pick} columns={2} />
      <Bar pct={((a.filter((x) => x !== null).length) / 10) * 100} />
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
        {i > 0 ? <Btn kind="ghost" mini label="Back" onPress={() => setI(i - 1)} /> : null}
        {i < 9 ? <Btn kind="ghost" mini label="Next" disabled={v === null} onPress={() => setI(i + 1)} /> : (
          <Btn kind="pri" label="See my result" disabled={a.some((x) => x === null)} testID="capital-done" onPress={() => {
            setState(D.saveCapital(s, a as number[], today));
            setDone(true);
            toast('Saved.');
          }} />
        )}
      </View>
      <Small style={{ marginTop: 10 }}>The Brief Assessment of Recovery Capital (BARC-10), a short survey used in recovery research.</Small>
    </Sheet>
  );
}

/** On Today, when a check is due. */
export function CapitalCard() {
  const { state: s, today, openSheet } = useLoaded();
  if (!capitalDue(s, today)) return null;
  const first = !s.rc.length;
  return (
    <Card testID="capital-card">
      <H3>{first ? 'Your recovery capital' : 'Your monthly recovery capital check'}</H3>
      <Small>{first ? 'Ten quick questions about what\'s holding your recovery up: home, health, people, purpose. It shows what to build next.' : 'Two minutes to see what\'s grown since last month.'}</Small>
      <Btn kind="ind" label={first ? 'Take it' : 'Check in'} onPress={() => openSheet(<CapitalSheet />)} testID="capital-open" />
    </Card>
  );
}

/** On the Plan tab: the latest result, its trend, and the next check. */
export function CapitalSummary() {
  const { state: s, today, openSheet } = useLoaded();
  const c = latest(s);
  return (
    <Card testID="capital-summary">
      <Row>
        <View style={{ flex: 1 }}>
          <B>Recovery capital</B>
          <Small>{c ? `${total(c)} of 60 · ${fmtShort(c.at)}${change(s) !== null ? ` · ${change(s)! >= 0 ? '+' : ''}${change(s)} since your first` : ''}` : 'Not taken yet'}</Small>
        </View>
        {c ? <Text style={st.score}>{total(c)}</Text> : null}
      </Row>
      {s.rc.length > 1 ? (
        <View style={st.spark} accessible accessibilityLabel={`Scores: ${s.rc.map((x) => total(x)).join(', ')}`}>
          {s.rc.slice(-8).map((x) => <View key={x.at} style={[st.bar, { height: Math.max(4, ((total(x) - 10) / 50) * 44) }]} />)}
        </View>
      ) : null}
      {c ? <House p={parts(c)} /> : null}
      <Btn kind="ghost" mini label={c ? (capitalDue(s, today) ? 'Take this month\'s check' : `Next check ${fmtShort(nextCheck(s) || addDays(today, 28))}. Take it now`) : 'Take it'} style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<CapitalSheet />)} />
    </Card>
  );
}

/** Connect (or disconnect) sleep from Apple Health. */
export function SleepSheet() {
  const { today, toast } = useLoaded();
  const sleep = useSleep();
  const last = (sleep.nights || []).filter((n) => n.date > addDays(today, -7)).slice(-7);
  return (
    <Sheet testID="sleep">
      <SheetTitle kicker="Apple Health" title="Sleep" />
      <Small>Bad sleep often comes before a return to use. If you connect Apple Health, Year One reads your sleep (from an Apple Watch, your iPhone or a sleep app) and watches for a change from your usual.</Small>
      <Card>
        <T>• Read only. Year One never writes to Health.</T>
        <T style={{ marginTop: 4 }}>• Worked out and kept on this phone only. Never synced, never on our servers, never shared with your family, your Seven or a treatment program.</T>
        <T style={{ marginTop: 4 }}>• Shows in your weekly review, and as a warning sign if you choose "Not sleeping, or sleeping all day".</T>
      </Card>
      {!sleep.available ? <Small style={{ marginTop: 10 }}>Apple Health isn't available on this device. It works on iPhone.</Small>
        : sleep.on ? (
          <>
            <H3 style={{ marginTop: 12 }}>Last nights</H3>
            {last.length ? last.map((n) => <Row key={n.date} style={{ marginTop: 4 }}><Small>{fmtShort(n.date)}</Small><B>{hm(n.mins)}</B></Row>) : <Small>No sleep recorded this week. If you wear an Apple Watch to bed or use Sleep in the Health app, it shows up here. If you didn't allow Year One to read sleep, turn it on in the Health app: Sharing, then Apps, then Year One.</Small>}
            <Btn kind="ghost" label="Disconnect and forget" onPress={() => { sleep.disconnect(); toast('Disconnected. Sleep data is removed from Year One on this phone.'); }} testID="sleep-off" />
          </>
        ) : (
          <Btn kind="ind" label="Connect Apple Health" testID="sleep-on" onPress={async () => {
            const ok = await sleep.connect();
            toast(ok ? 'Connected. Year One will read your sleep from now on.' : "Couldn't connect. You can allow it in the Health app under Sharing, then Apps.");
          }} />
        )}
    </Sheet>
  );
}

const st = StyleSheet.create({
  score: { fontFamily: F.heavy, fontSize: 40, color: C.ink },
  spark: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 48, marginTop: 8 },
  bar: { width: 14, borderRadius: 4, backgroundColor: C.violet },
});
