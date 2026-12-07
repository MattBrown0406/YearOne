import React, { useState } from 'react';
import { Platform, Share, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Bar, Btn, Card, Choice, Field, H1, H2, Pill, Row, Screen, Small, Stepper } from '../../src/components/ui';
import { addDays, diffDays, DOW, fmtLong, pl } from '../../src/domain/dates';
import { medAdherence, weekHas, weekStart, weekStats } from '../../src/domain/plan';
import { notifsFor } from '../../src/domain/reminders';
import { plusNow } from '../../src/lib/plusState';
import * as D from '../../src/domain/state';
import type { ContractKey } from '../../src/domain/types';
import { shareText } from '../../src/lib/share';
import { useLoaded } from '../../src/lib/store';
import { C, F } from '../../src/lib/theme';
import { PlanFormSheet, ServiceIdeasSheet } from '../../src/sheets/PlanForms';
import { AppointmentSheet, AppointmentsCalendar, AppointmentsList } from '../../src/sheets/Aftercare';
import { BuilderCard } from '../../src/sheets/Builder';
import { CoachTerm } from '../../src/sheets/Coach';
import { CapitalSummary, SleepSheet } from '../../src/sheets/Growth';
import { RemindersSheet } from '../../src/sheets/Settings';
import { RefillSheet, SummaryTerm, WarningSignsSheet, WeeklyReviewSheet } from '../../src/sheets/Weekly';
import { reviewWeek, signOf } from '../../src/domain/weekly';

function Meter({ n, v }: { n: string; v: [number, number] }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
      <Text style={[st.small, { width: 86 }]}>{n}</Text>
      <View style={{ flex: 1 }}><Bar pct={v[1] ? (v[0] / v[1]) * 100 : 0} /></View>
      <Text style={[st.small, { width: 56, textAlign: 'right' }]}>{v[0]} of {v[1]}</Text>
    </View>
  );
}

function Contract() {
  const { state: s, today, setState, toast, openSheet } = useLoaded();
  const c = s.contract;
  const [stepUp, setStepUp] = useState(s.pend.stepUp?.v ?? c.stepUp);
  const [witness, setWitness] = useState(s.pend.witness?.v ?? c.witness);
  const when = (at: string) => new Date(D.pendingAt(at)).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  const callOpts = s.seven.map((p) => [p.id, p.n] as [string, string]);
  const callName = (id: string) => s.seven.find((p) => p.id === id)?.n || 'someone';
  const tellWitness = (label: string, at: string) => {
    if (!c.witness.trim()) return;
    shareText(`${c.witness.trim()}, I'm changing my recovery Contract: ${label}. It takes effect ${when(at)}.`).then((r) => { if (r === 'copied') toast('Message copied. Paste it into a text to them.'); });
  };
  return (
    <>
      <H2>Your Contract</H2>
      <Small>Written by you on a clear day. Adding a commitment takes effect now. Changing or removing one waits 72 hours, and you can tell your witness.</Small>
      {(Object.entries(s.pend) as [ContractKey, { v: string; label: string; at: string }][]).map(([k, p]) => (
        <Card key={k} style={{ borderWidth: 2, borderColor: C.bronze }}>
          <B>Change waiting</B>
          <Small muted={false}>{p.label}. Takes effect {when(p.at)}.</Small>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn kind="ghost" mini label="Keep it as it was" style={{ marginTop: 8 }} onPress={() => { setState(D.cancelPending(s, k)); if (k === 'stepUp') setStepUp(c.stepUp); if (k === 'witness') setWitness(c.witness); toast('Kept as it was.'); }} />
            {c.witness.trim() ? <Btn kind="ghost" mini label={`Tell ${c.witness.trim()}`} style={{ marginTop: 8 }} onPress={() => tellWitness(p.label, p.at)} /> : null}
          </View>
        </Card>
      ))}
      <View style={st.doc}>
        <View style={st.term}>
          <Row><B>Verified testing</B><Pill label="Premium · Coming soon" tone="bronze" /></Row>
          <Small muted={false}>Random, observed testing through a lab partner, with positives confirmed by a lab. Clean results will count toward your level. Self-reported results never count as tests.</Small>
          <Btn kind="ghost" mini label={s.notifyTesting ? "We'll let you know" : 'Notify me when it launches'} disabled={s.notifyTesting} style={{ marginTop: 8, alignSelf: 'flex-start' }}
            onPress={() => { setState(D.update(s, (n) => { n.notifyTesting = true; })); toast("You're on the list for verified testing."); }} />
        </View>
        <View style={st.term}>
          <B>If I use, I call at my first sober moment</B>
          <Small>Not while I'm under the influence. If I'm in danger, I call 911 or 988 right away.</Small>
          {callOpts.length ? (
            <Choice options={callOpts} value={s.pend.call?.v ?? c.call} onChange={(v) => {
              const r = D.changeContract(s, 'call', v, `If I use, I call ${callName(v)} at my first sober moment`, today);
              setState(r.state);
              toast(r.message);
            }} />
          ) : <Small style={{ color: C.coralInk, marginTop: 6 }} muted={false}>Add people to your Seven first, then choose who you'll call.</Small>}
        </View>
        <View style={st.term}>
          <B>If I use, I step up care</B>
          <Field label="What stepping up means for me" multiline placeholder="Tell my counselor the same day, and go to intensive outpatient three evenings a week for four weeks." value={stepUp} onChangeText={setStepUp} maxLength={400} testID="stepup" />
          <Btn kind="ghost" mini label="Save" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => {
            const r = D.changeContract(s, 'stepUp', stepUp, 'My step-up plan changes', today);
            setState(r.state);
            toast(r.message);
          }} />
        </View>
        <View style={st.term}>
          <B>Witness (optional)</B>
          <Small>Someone who knows about this Contract: a sponsor, coach or counselor.</Small>
          <Field label="Their name" value={witness} onChangeText={setWitness} maxLength={40} />
          <Btn kind="ghost" mini label="Save" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => {
            const r = D.changeContract(s, 'witness', witness, witness.trim() ? `My witness becomes ${witness.trim()}` : 'I remove my witness', today);
            setState(r.state);
            toast(r.message);
          }} />
        </View>
        <View style={st.term}>
          <B>When my warning signs stack up, I let someone know</B>
          <Small muted={false}>{(s.pend.warn?.v ?? c.warn) ? `I text ${callName(s.pend.warn?.v ?? c.warn)}.` : 'Only I see it.'}</Small>
          <Btn kind="ghost" mini label="Choose" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<WarningSignsSheet />)} />
        </View>
        <View style={st.term}>
          {/* Keyed on the term as it stands, so "Keep it as it was" (or a change taking effect) resets the form. */}
          <SummaryTerm key={s.pend.sum?.v ?? c.sum} />
        </View>
        <View style={st.term}>
          <CoachTerm />
        </View>
        <View style={st.term}>
          <B>What a return to use never takes</B>
          <Small muted={false}>My bricks, my opened letters, my notes sent, my medals, and earned ladder rungs, which come back after two weeks.</Small>
        </View>
        <View>
          <Text style={st.sig}>{s.profile.name}</Text>
          <Small>{c.signed ? `Signed ${fmtLong(c.signed)}` : 'Signed when you choose who you call'}{c.witness ? ` · Witness: ${c.witness}` : ''}</Small>
        </View>
      </View>
    </>
  );
}

export default function Plan() {
  const { state: s, today, setState, toast, openSheet } = useLoaded();
  const P = s.plan;
  const w0 = weekStart(s, today);
  const stw = weekStats(s, w0, today);
  const weeks: [string, number, boolean][] = [];
  for (let k = 7; k >= 0; k--) {
    const w = addDays(w0, -7 * k);
    if (diffDays(s.startDate, w) < 0) continue;
    weeks.push([w, k > 0 && s.wkScores[w] != null ? s.wkScores[w] : weekStats(s, w, today).score, k === 0]);
  }
  const nt = notifsFor(s, today, { plus: plusNow.active });
  const remove = (k: 'meds' | 'svc', id: string) => { setState(D.update(s, (n) => { (n.plan[k] as { id: string }[]) = (n.plan[k] as { id: string }[]).filter((x) => x.id !== id); })); toast('Removed from your plan.'); };
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen testID="plan">
        <H1>Your plan</H1>
        <Small>Built by you, measured every week. A week counts as kept at 80% or more.</Small>
        <BuilderCard />
        <Card>
          <Row>
            <View><B>Reminders</B><Small>{s.notif.on ? `${pl(nt.length, 'reminder')} today${nt[0] ? `, first at ${nt[0].t}` : ''}` : 'Off'}</Small></View>
            <Btn kind="ghost" mini label="Edit" onPress={() => openSheet(<RemindersSheet />)} />
          </Row>
        </Card>
        <Card>
          <Row>
            <View>
              <Text style={st.big} testID="week-score">{stw.score}%</Text>
              <Small>this week{stw.partial ? ' so far' : ''}</Small>
            </View>
            <View style={{ alignItems: 'flex-end' }}><Text style={{ fontFamily: F.bold, fontSize: 22, color: C.ink }}>{s.keptWeeks}</Text><Small>weeks kept</Small></View>
          </Row>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, height: 90, marginTop: 10 }} accessible accessibilityLabel="Weekly plan scores">
            {weeks.map(([w, sc, cur], i) => (
              <View key={w} style={{ flex: 1, alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                <View style={{ width: '70%', height: Math.max(4, sc * 0.7), borderRadius: 4, backgroundColor: sc >= 80 ? C.coral : C.sky }} />
                <Text style={[st.small, { fontSize: 12 }, cur && { fontFamily: F.bold }]}>{cur ? 'Now' : `W${diffDays(s.startDate, w) / 7 + 1}`}</Text>
              </View>
            ))}
          </View>
          <Meter n="Meetings" v={stw.meet} />
          <Meter n="Appointments" v={stw.ther} />
          <Meter n="Medication" v={stw.meds} />
          <Meter n="Service" v={stw.svc} />
          <Meter n="In person" v={stw.inp} />
        </Card>

        <H2>Meetings</H2>
        <Card style={{ marginTop: 6 }}>
          <Row>
            <View style={{ flex: 1 }}>
              <B>{P.meet.target} a week</B>
              <Small>{P.meet.home ? `Home group: ${P.meet.home} · ${DOW[P.meet.hday]} ${P.meet.htime}` : 'No home group yet'}</Small>
            </View>
            <Stepper label="meetings a week" value={P.meet.target} min={1} max={14} onChange={(v) => setState(D.update(s, (n) => { n.plan.meet.target = v; }))} />
          </Row>
          <Btn kind="ghost" mini label={P.meet.home ? 'Change home group' : 'Add a home group'} style={{ marginTop: 10, alignSelf: 'flex-start' }} onPress={() => openSheet(<PlanFormSheet kind="home" />)} testID="home-btn" />
          {P.meet.home ? <Btn kind="ghost" mini label="Remove home group" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => setState(D.update(s, (n) => { n.plan.meet.home = ''; }))} /> : null}
        </Card>

        <H2>Aftercare and appointments</H2>
        <Small>Therapy, IOP, a prescriber, probation, court. Once, weekly, twice a week, every other week or monthly. After each one: "Did you go?"</Small>
        <AppointmentsList />
        <Btn kind="ghost" mini label="Add an appointment" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<AppointmentSheet />)} testID="add-ther" />
        {P.ther.length ? <AppointmentsCalendar /> : null}

        <H2>Medication</H2>
        {P.meds.map((m) => {
          const left = diffDays(today, m.refill);
          return (
            <View key={m.id} style={st.li}>
              <View style={{ flex: 1 }}>
                <B>{m.n}</B>
                <Small>{m.times.join(', ')} · {medAdherence(s, m.id, today)}% taken, last 30 days</Small>
                <Small muted={left > 3} style={left <= 3 ? { color: C.coralInk, fontFamily: F.semibold } : undefined}>{left < 0 ? 'Refill overdue' : left === 0 ? 'Refill due today' : `Refill in ${pl(left, 'day')}`}</Small>
              </View>
              <View style={{ gap: 6 }}>
                <Btn kind="ghost" mini label="Refilled" onPress={() => openSheet(<RefillSheet id={m.id} />)} />
                <Btn kind="ghost" mini label="Remove" accessibilityLabel={`Remove ${m.n}`} onPress={() => remove('meds', m.id)} />
              </View>
            </View>
          );
        })}
        <Btn kind="ghost" mini label="Add medication" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<PlanFormSheet kind="med" />)} testID="add-med" />
        <Small style={{ marginTop: 8 }}>Take medication as your prescriber directs. Year One only reminds and records.</Small>

        <H2>Service and connection</H2>
        <Small>Commitments that get you out of the house and around people: service at your home group, volunteering, and showing up in person.</Small>
        {P.svc.map((x) => {
          const h = weekHas(s, x.id, today);
          const dd = !!h && diffDays(w0, h) >= 0;
          return (
            <View key={x.id} style={st.li}>
              <View style={{ flex: 1 }}>
                <Small style={{ color: C.coralInk, fontFamily: F.semibold }} muted={false}>{x.c}</Small>
                <B>{x.n}</B>
                <Small>{[x.w, `${x.day < 0 ? 'Any day' : DOW[x.day]} ${x.time}`.trim()].filter(Boolean).join(' · ')}</Small>
                <Small muted={!dd}>{dd ? 'Done this week' : 'Not yet this week'}</Small>
              </View>
              <Btn kind="ghost" mini label="Remove" accessibilityLabel={`Remove ${x.n}`} onPress={() => remove('svc', x.id)} />
            </View>
          );
        })}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind="ind" label="Find a commitment" style={{ flex: 1 }} onPress={() => openSheet(<ServiceIdeasSheet />)} />
          <Btn kind="ghost" label="Add my own" style={{ flex: 1 }} onPress={() => openSheet(<PlanFormSheet kind="svc" />)} testID="add-svc" />
        </View>
        <Card>
          <Row>
            <View style={{ flex: 1 }}>
              <B>In person: {P.inTarget} a week</B>
              <Small>Meetings, sessions and service, face to face. Calls don't count here.</Small>
            </View>
            <Stepper label="in-person goal" value={P.inTarget} min={1} max={21} onChange={(v) => setState(D.update(s, (n) => { n.plan.inTarget = v; }))} />
          </Row>
        </Card>
        <H2>Staying ahead of it</H2>
        <Card testID="signs-card">
          <B>My warning signs</B>
          <Small>{s.warn.signs.length ? s.warn.signs.map((k) => signOf(k)?.label).filter(Boolean).join(' · ') : "The signs that have come before using for you. Year One watches the ones it can see, only on this phone."}</Small>
          <Btn kind="ghost" mini label={s.warn.signs.length ? 'Edit' : 'Choose my warning signs'} style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<WarningSignsSheet />)} testID="signs-open" />
        </Card>
        {Platform.OS === 'ios' ? (
          <Card testID="sleep-card">
            <B>Sleep</B>
            <Small>Connect Apple Health and Year One watches for a change from your usual, on this phone only.</Small>
            <Btn kind="ghost" mini label="Sleep and Apple Health" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<SleepSheet />)} />
          </Card>
        ) : null}
        <CapitalSummary />
        <Card>
          <B>Weekly review</B>
          <Small>Every Sunday: your week in numbers, a win, a hard moment, what's coming, and next week's plan.</Small>
          <Btn kind="ghost" mini label="Review this week" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<WeeklyReviewSheet week={reviewWeek(today)} />)} testID="review-plan-open" />
        </Card>
        <Contract />
      </Screen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  small: { fontFamily: F.regular, fontSize: 14, color: C.ink },
  big: { fontFamily: F.heavy, fontSize: 52, lineHeight: 56, color: C.ink, letterSpacing: -1 },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  doc: { borderWidth: 1.5, borderColor: C.line, borderRadius: 18, padding: 16, marginTop: 12, gap: 14 },
  term: { borderBottomWidth: 1, borderBottomColor: C.line, paddingBottom: 14 },
  sig: { fontFamily: F.quote, fontStyle: 'italic', fontSize: 28, color: C.ink },
});
