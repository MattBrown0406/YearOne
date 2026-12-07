import { useRouter } from 'expo-router';
import { PlusSheet, usePlusActive } from './Plus';
import React, { useState } from 'react';
import { Linking, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Check, Choice, Field, H3, Small, T } from '../components/ui';
import { addDays, diffDays, fmtShort, fmtUS, parseUS, pl, type DateStr } from '../domain/dates';
import * as D from '../domain/state';
import type { Profile } from '../domain/types';
import * as W from '../domain/weekly';
import { dial, useActions } from '../lib/actions';
import { groupText } from '../lib/sms';
import { useLoaded } from '../lib/store';
import { useSleep } from '../lib/health';
import { hm } from '../domain/sleep';
import { C, F } from '../lib/theme';
import { RideItOutSheet } from './Support';

const personName = (s: ReturnType<typeof useLoaded>['state'], id: string) => s.seven.find((p) => p.id === id)?.n || '';

// ---------------------------------------------------------------------------------------------------------------
// #7 Personal warning signs

export function WarningSignsSheet() {
  const { state: s, today, setState, toast, closeSheet } = useLoaded();
  const [mine, setMine] = useState<string[]>(s.warn.signs);
  const flip = (k: string, v: boolean) => setMine(v ? [...mine, k] : mine.filter((x) => x !== k));
  const withPhone = s.seven.filter((p) => p.phone.trim());
  const warnNow = s.pend.warn?.v ?? s.contract.warn;
  return (
    <Sheet testID="warning-signs">
      <SheetTitle kicker="Your warning signs" title="What usually comes first, for you?" />
      <Small>
        Pick the signs that have come before using in the past. Year One watches the ones it can see in your own records, only on your phone,
        and asks you about the rest in your weekly review. When two or more show up together, it will say so, gently.
      </Small>
      <H3 style={{ marginTop: 14 }}>Year One can notice these</H3>
      {W.SIGNS.filter((x) => x.auto).map((x) => <Check key={x.k} label={x.label} sub={x.sub} value={mine.includes(x.k)} onChange={(v) => flip(x.k, v)} testID={`sign-${x.k}`} />)}
      <H3 style={{ marginTop: 14 }}>Only you can notice these</H3>
      {W.SIGNS.filter((x) => !x.auto).map((x) => <Check key={x.k} label={x.label} value={mine.includes(x.k)} onChange={(v) => flip(x.k, v)} testID={`sign-${x.k}`} />)}
      <Card>
        <H3>When they stack up, I let someone know</H3>
        <Small>Part of your Contract. Choosing someone takes effect now; going back to "only me" waits 72 hours.</Small>
        {withPhone.length ? (
          <Choice
            options={[['', 'Only me'], ...withPhone.map((p) => [p.id, `Text ${p.n}`] as [string, string])]}
            value={warnNow}
            onChange={(v) => {
              const r = D.changeContract(s, 'warn', v, v ? `When my warning signs stack up, I text ${personName(s, v)}` : 'When my warning signs stack up, only I see it', today);
              setState(r.state);
              toast(r.message);
            }}
          />
        ) : <Small style={{ marginTop: 6 }}>Add phone numbers to people in your Seven to choose someone.</Small>}
      </Card>
      <Btn
        kind="pri"
        label="Save my warning signs"
        testID="signs-save"
        onPress={() => {
          // While the Contract says someone hears when these stack up, dropping a sign would quietly loosen it.
          const dropped = s.warn.signs.filter((k) => !mine.includes(k));
          if (dropped.length && s.contract.warn) {
            toast(`Your Contract says you text ${personName(s, s.contract.warn)} when these stack up. To watch fewer signs, change that first (it waits 72 hours).`);
            return;
          }
          setState(D.update(s, (x) => { x.warn.signs = mine; }));
          toast(mine.length ? `Watching ${pl(mine.length, 'sign')}, only on this phone.` : 'No warning signs saved.');
          closeSheet();
        }}
      />
    </Sheet>
  );
}

/** "Which of your warning signs showed up lately?" for the ones only the person can see. */
export function SelfCheck({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { state: s } = useLoaded();
  const own = W.SIGNS.filter((x) => !x.auto && s.warn.signs.includes(x.k));
  if (!own.length) return null;
  return (
    <View testID="self-check">
      {own.map((x) => <Check key={x.k} label={x.label} value={value.includes(x.k)} onChange={(v) => onChange(v ? [...value, x.k] : value.filter((k) => k !== x.k))} />)}
    </View>
  );
}

export function SelfCheckSheet() {
  const { state: s, today, setState, closeSheet, toast } = useLoaded();
  const [v, setV] = useState<string[]>(s.warn.self[today] ?? []);
  return (
    <Sheet testID="self-check-sheet">
      <SheetTitle kicker="Your warning signs" title="Which have shown up lately?" />
      <Small>Only you can see these. Honest answers help Year One notice a pattern early.</Small>
      <SelfCheck value={v} onChange={setV} />
      <Btn kind="pri" label="Save" onPress={() => { setState(D.update(s, (x) => { x.warn.self[today] = v; })); toast('Saved, only on your account.'); closeSheet(); }} />
    </Sheet>
  );
}

/** On Today, only when two or more of the person's own signs show up together. Warm, never alarming. */
export function WarningCard() {
  const { state: s, today, setState, update, toast, openSheet } = useLoaded();
  const A = useActions();
  const sleep = useSleep();
  const plusActive = usePlusActive();
  const signs = W.warningDue(s, today, Date.now(), sleep.nights);
  if (!signs) return null;
  const who = D.sevenNext(s);
  const tell = s.seven.find((p) => p.id === s.contract.warn && p.phone.trim());
  return (
    <Card testID="warning-card" style={{ borderWidth: 2, borderColor: C.gold }}>
      <H3>This looks like the pattern you asked us to watch for</H3>
      {signs.map((x) => <T key={x.k} style={{ marginTop: 4 }}>• {x.label} <Small>({x.why.toLowerCase()})</Small></T>)}
      <Small style={{ marginTop: 8 }}>You picked these on a clear day. Noticing early is the point. One small step today changes the pattern.</Small>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        {who ? <Btn kind="ind" mini label={who.phone ? `Call ${who.n}` : `I called ${who.n}`} onPress={() => A.logCall(who.id, !!who.phone)} style={{ marginTop: 8 }} /> : null}
        <Btn kind="ghost" mini label="Not Alone" onPress={() => openSheet(<RideItOutSheet />)} style={{ marginTop: 8 }} />
        {/* No upgrade prompts in hard moments: the review button shows only to people who have it. */}
        {plusActive ? <Btn kind="ghost" mini label="Weekly review" onPress={() => openSheet(<WeeklyReviewSheet week={W.reviewWeek(today)} />)} style={{ marginTop: 8 }} /> : null}
      </View>
      {tell ? (
        <View style={{ marginTop: 10 }}>
          <Small muted={false}>{s.warn.told === today ? `You let ${tell.n} know today.` : `Your Contract says to let ${tell.n} know when this happens.`}</Small>
          {s.warn.told === today ? null : (
            <Btn kind="pri" label={`Text ${tell.n}`} testID="warn-tell" onPress={async () => {
              const ok = await groupText([tell.phone], W.warnMessage(s.profile.name.trim() || 'me', signs));
              if (!ok) { toast("Couldn't open your messages app on this device."); return; }
              if (ok === 'cancelled') return;
              // After the await: apply to the latest state, not the one this card rendered with.
              update((cur) => D.update(cur, (x) => { x.warn.told = today; }));
            }} />
          )}
        </View>
      ) : null}
      <Btn kind="ghost" mini label="I'm OK, thanks" testID="warn-snooze" onPress={() => { setState(D.update(s, (x) => { x.warn.snooze = addDays(today, 2); /* quiet today and the next two days */ })); toast("OK. We'll keep an eye out, quietly."); }} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// #8 Weekly review, #9 weekly summary

export function ReviewCard() {
  const { state: s, today, openSheet } = useLoaded();
  const w = W.reviewDue(s, today);
  const active = usePlusActive();
  if (!active) return null;
  if (!w) return null;
  return (
    <Card testID="review-card" style={{ backgroundColor: C.violetTint }}>
      <H3>Your week in review</H3>
      <Small>A few minutes to look back at this week and plan the next one.</Small>
      <Btn kind="ind" label="Start my review" onPress={() => openSheet(<WeeklyReviewSheet week={w} />)} testID="review-open" />
    </Card>
  );
}

const Stat = ({ n, l }: { n: string | number; l: string }) => (
  <View style={{ width: '33.3%', paddingVertical: 8 }}>
    <T style={{ fontFamily: F.heavy, fontSize: 24, color: C.ink }}>{n}</T>
    <Small>{l}</Small>
  </View>
);

/** Part of Year One Plus. */
export function WeeklyReviewSheet(props: { week: DateStr }) {
  const active = usePlusActive();
  return active ? <WeeklyReviewSheetInner {...props} /> : <PlusSheet feature="The weekly review" />;
}

function WeeklyReviewSheetInner({ week }: { week: DateStr }) {
  const { state: s, today, setState, toast, replaceSheet, closeSheet } = useLoaded();
  const router = useRouter();
  const sleep = useSleep();
  const n = W.weekNumbers(s, week, today, sleep.nights);
  const done = s.reviews.find((r) => r.w === week);
  const [win, setWin] = useState(done?.win ?? '');
  const [hard, setHard] = useState(done?.hard ?? '');
  const [ahead, setAhead] = useState(done?.ahead ?? '');
  const [aheadDate, setAheadDate] = useState('');
  const [next, setNext] = useState(done?.next ?? '');
  const [selfSigns, setSelfSigns] = useState<string[]>(s.warn.self[today] ?? []);
  const end = diffDays(week, today) >= 0 ? week : today;
  const coming = s.storms.filter((x) => diffDays(end, x.date) > 0 && diffDays(end, x.date) <= 8);
  const hasSelf = W.SIGNS.some((x) => !x.auto && s.warn.signs.includes(x.k));
  const P = s.plan;
  const save = () => {
    const d = aheadDate.trim() ? parseUS(aheadDate.trim()) : null;
    if (aheadDate.trim() && (!d || diffDays(today, d) < 0)) { toast(`Use a date from today on, like ${fmtUS(addDays(today, 7))}.`); return; }
    const next0 = D.update(s, (x) => {
      x.reviews = [...x.reviews.filter((r) => r.w !== week), { w: week, at: new Date().toISOString(), win: win.trim(), hard: hard.trim(), ahead: ahead.trim(), next: next.trim() }];
      if (hasSelf) x.warn.self[today] = selfSigns;
      if (d && ahead.trim()) x.storms.push({ id: D.uid('s'), n: ahead.trim().slice(0, 60), date: d, p: '' });
    });
    setState(next0);
    toast('Week reviewed.');
    if (W.parseSum(next0.contract.sum).to) replaceSheet(<SendSummarySheet week={week} />);
    else closeSheet();
  };
  return (
    <Sheet testID="review">
      <SheetTitle kicker="Weekly review" title={`Your week, ${fmtShort(n.from)} to ${fmtShort(end)}`} />
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
          <Stat n={`${n.kept}`} l="days kept" />
          <Stat n={n.checkins} l="check-ins" />
          <Stat n={`${n.plan}%`} l="plan this week" />
          <Stat n={n.meetings} l={n.meetings === 1 ? 'meeting' : 'meetings'} />
          <Stat n={n.people} l="people in your Seven" />
          {n.meds !== null ? <Stat n={`${n.meds}%`} l="doses taken" /> : <Stat n={n.ridden} l="times through Not Alone" />}
          {n.appts.due ? <Stat n={`${n.appts.went} of ${n.appts.due}`} l="appointments kept" /> : null}
          {n.sleep !== null ? <Stat n={hm(n.sleep)} l="asleep a night" /> : null}
        </View>
      </Card>
      <Field label="One win this week" placeholder="Called my sponsor before it got loud" value={win} onChangeText={setWin} multiline maxLength={300} testID="review-win" />
      <Field label="One hard moment" placeholder="Friday after work" value={hard} onChangeText={setHard} multiline maxLength={300} testID="review-hard" />
      {hasSelf ? (
        <Card>
          <H3>Your warning signs</H3>
          <Small>Did any of the ones only you can see show up this week?</Small>
          <SelfCheck value={selfSigns} onChange={setSelfSigns} />
        </Card>
      ) : null}
      <Card>
        <H3>Coming up next week</H3>
        {coming.length ? coming.map((x) => <T key={x.id} style={{ marginTop: 4 }}>• {x.n}, {fmtShort(x.date)}{x.p ? '' : ' (no plan yet: add one on the Year tab)'}</T>) : <Small>No hard dates on your calendar next week.</Small>}
        <Field label="Anything coming up that could be hard?" placeholder="Payday, a family event, an anniversary" value={ahead} onChangeText={setAhead} maxLength={120} testID="review-ahead" />
        <Field label="Date, to add it to your hard dates (optional)" placeholder="MM/DD/YYYY" value={aheadDate} onChangeText={setAheadDate} maxLength={10} testID="review-ahead-date" />
      </Card>
      <Card>
        <H3>Next week's plan</H3>
        <Small>
          {P.meet.target} meeting{P.meet.target === 1 ? '' : 's'} · {P.inTarget} in person{P.ther.length ? ` · ${pl(P.ther.length, 'session')}` : ''}{P.meds.length ? ` · ${pl(P.meds.length, 'medication')}` : ''}{P.svc.length ? ` · ${pl(P.svc.length, 'service commitment')}` : ''}
        </Small>
        <Btn kind="ghost" mini label="Adjust my plan" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => { closeSheet(); router.navigate('/(tabs)/plan'); }} />
        <Field label="One thing I'll do differently next week" value={next} onChangeText={setNext} multiline maxLength={300} testID="review-next" />
      </Card>
      <Btn kind="pri" label={done ? 'Update my review' : 'Finish my review'} onPress={save} testID="review-save" />
    </Sheet>
  );
}

export function SendSummarySheet({ week }: { week: DateStr }) {
  const { state: s, today, closeSheet, toast } = useLoaded();
  const { to, fields } = W.parseSum(s.contract.sum);
  const p = s.seven.find((x) => x.id === to);
  const text = W.summaryText(s, week, today, fields);
  return (
    <Sheet testID="send-summary">
      <SheetTitle kicker="Weekly summary" title={p ? `For ${p.n}` : 'Weekly summary'} />
      <Small>Your Contract says you send this each week. It includes only what you chose, nothing else.</Small>
      <Card><T testID="summary-text">{text}</T></Card>
      {p?.phone.trim() ? (
        <Btn kind="pri" label={`Text it to ${p.n}`} testID="summary-send" onPress={async () => {
          const ok = await groupText([p.phone], text);
          if (!ok) { toast("Couldn't open your messages app on this device."); return; }
          if (ok === 'cancelled') return;
          closeSheet();
        }} />
      ) : <Small style={{ marginTop: 6, color: C.coralInk }} muted={false}>Add a phone number for {p?.n || 'them'} on the Seven tab to text it.</Small>}
      <Btn kind="ghost" label="Not now" onPress={closeSheet} />
    </Sheet>
  );
}

/** The weekly summary term in the Contract: who gets it, and exactly what's in it. */
export function SummaryTerm() {
  const { state: s, today, setState, toast, openSheet } = useLoaded();
  const live = W.parseSum(s.pend.sum?.v ?? s.contract.sum);
  const [to, setTo] = useState(live.to);
  const [fields, setFields] = useState<string[]>(live.fields.length ? live.fields : ['kept', 'meetings', 'plan']);
  const withPhone = s.seven.filter((p) => p.phone.trim());
  const cur = W.parseSum(s.contract.sum);
  const active = usePlusActive();
  // Setting up a summary is part of Plus; one already in the Contract keeps working (nothing is taken away).
  if (!active && !cur.to && !s.pend.sum) {
    return (
      <View testID="summary-term">
        <B>Each week, I send a summary to</B>
        <Small>A sponsor, coach or family member gets your week in numbers, only the parts you choose. Part of Year One Plus.</Small>
        <Btn kind="ghost" mini label="See Plus" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<PlusSheet feature="The weekly summary" />)} />
      </View>
    );
  }
  return (
    <View testID="summary-term">
      <B>Each week, I send a summary to</B>
      <Small>Someone who's in your corner: a sponsor, coach or family member. Only the parts you choose, never your notes, letters or what you write.</Small>
      {withPhone.length ? (
        <Choice options={[['', 'No one'], ...withPhone.map((p) => [p.id, p.n] as [string, string])]} value={to} onChange={setTo} />
      ) : <Small style={{ color: C.coralInk, marginTop: 6 }} muted={false}>Add someone with a phone number to your Seven first.</Small>}
      {to ? W.SUM_FIELDS.map(([k, l]) => <Check key={k} label={l} value={fields.includes(k)} onChange={(v) => setFields(v ? [...fields, k] : fields.filter((x) => x !== k))} testID={`sum-${k}`} />) : null}
      {to ? <Small style={{ marginTop: 6 }}>Preview: {W.summaryText(s, W.reviewWeek(today), today, fields)}</Small> : null}
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn kind="ghost" mini label="Save" style={{ marginTop: 8 }} testID="sum-save" onPress={() => {
          const v = W.formatSum(to, fields);
          const label = v ? `My weekly summary goes to ${personName(s, to)}: ${W.SUM_FIELDS.filter(([k]) => fields.includes(k)).map(([, l]) => l.toLowerCase()).join(', ')}` : 'I stop sending a weekly summary';
          const r = D.changeContract(s, 'sum', v, label, today);
          setState(r.state);
          toast(r.message);
        }} />
        {cur.to ? <Btn kind="ghost" mini label="Send this week's summary now" style={{ marginTop: 8 }} onPress={() => openSheet(<SendSummarySheet week={W.reviewWeek(today)} />)} /> : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// #12 Medication refills

export function RefillCard() {
  const { state: s, today, openSheet } = useLoaded();
  const due = W.refillsDue(s, today);
  if (!due.length) return null;
  return (
    <Card testID="refill-card" style={{ borderWidth: 2, borderColor: C.coral }}>
      <H3>{due.length === 1 ? 'A refill is coming up' : 'Refills coming up'}</H3>
      {due.map(({ m, left }) => (
        <View key={m.id} style={{ marginTop: 6 }}>
          <B>{m.n}</B>
          <Small muted={false} style={{ color: left <= 2 ? C.coralInk : C.ink, fontFamily: F.semibold }}>{W.refillLabel(left)}</Small>
          <Btn kind="ghost" mini label="I picked it up" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => openSheet(<RefillSheet id={m.id} />)} testID={`refilled-${m.id}`} />
        </View>
      ))}
      <Small style={{ marginTop: 8 }}>Running out is a risk point. Call your pharmacy or prescriber now so there's no gap, especially for buprenorphine or methadone.</Small>
    </Card>
  );
}

export function RefillSheet({ id }: { id: string }) {
  const { state: s, today, setState, toast, closeSheet } = useLoaded();
  const m = s.plan.meds.find((x) => x.id === id);
  const [days, setDays] = useState(30);
  if (!m) return null;
  return (
    <Sheet testID="refill">
      <SheetTitle kicker="Refill" title={`${m.n}: picked up`} />
      <Choice label="How many days does this supply last?" options={[[7, '7 days'], [14, '14 days'], [28, '28 days'], [30, '30 days'], [90, '90 days']]} value={days} onChange={setDays} />
      <Btn kind="pri" label="Save" testID="refill-save" onPress={() => {
        setState(D.update(s, (x) => { const q = x.plan.meds.find((y) => y.id === id); if (q) q.refill = addDays(today, days); }));
        toast(`Next refill on ${fmtShort(addDays(today, days))}. We'll remind you 5 days and 2 days before.`);
        closeSheet();
      }} />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// #13 Are you safe right now?

export function SafeCheck({ who }: { who: { n: string; phone: string } | null }) {
  const [a, setA] = useState<'' | 'yes' | 'no'>('');
  if (a === 'yes') return <Small style={{ marginTop: 8 }} testID="safe-yes">Good. Let's ride this out together.</Small>;
  return (
    <Card testID="safe-check" style={{ borderWidth: 2, borderColor: a === 'no' ? C.coral : C.line }}>
      <H3>Are you safe right now?</H3>
      {a === 'no' ? (
        <>
          <T>Reach someone now. You don't have to explain it well.</T>
          <Btn kind="pri" label="Call 988" onPress={() => dial('988')} testID="safe-988" />
          <Btn kind="ind" label="Text 988" onPress={() => Linking.openURL('sms:988').catch(() => {})} />
          {who?.phone ? <Btn kind="ind" label={`Call ${who.n}`} onPress={() => dial(who.phone.replace(/[^\d+]/g, ''))} /> : null}
          <Btn kind="ghost" label="In danger right now: call 911" onPress={() => dial('911')} />
          <Btn kind="ghost" mini label="I'm safe now" onPress={() => setA('yes')} style={{ marginTop: 8, alignSelf: 'flex-start' }} />
        </>
      ) : (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind="ind" label="Yes, I'm safe" style={{ flex: 1 }} onPress={() => setA('yes')} testID="safe-yes-btn" />
          <Btn kind="pri" label="No" style={{ flex: 1 }} onPress={() => setA('no')} testID="safe-no-btn" />
        </View>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// #14 Naloxone

export const NALOXONE_URL = 'https://nextdistro.org/';

export function NaloxoneInfo() {
  return (
    <View testID="naloxone-info">
      <Small style={{ marginTop: 6 }}>
        Naloxone nasal spray (Narcan) is sold without a prescription at most US pharmacies. Many health departments and harm reduction programs
        give it out free, and NEXT Distro can mail it free in many areas. Keep it where people you live with can find it.
      </Small>
      <Btn kind="ghost" mini label="Find free naloxone (NEXT Distro)" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => Linking.openURL(NALOXONE_URL).catch(() => {})} />
    </View>
  );
}

export function NaloxoneQuestion({ P, set }: { P: Profile; set: (p: Profile) => void }) {
  return (
    <View style={{ marginTop: 12 }} testID="naloxone-q">
      <B>Do you have naloxone (Narcan) at home?</B>
      <Small>Fentanyl is now in much of the drug supply, including pills and stimulants. Naloxone reverses an opioid overdose, and it protects you and the people around you.</Small>
      <Choice
        options={[['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure'], ['skip', "I'd rather not say"]]}
        value={P.naloxone}
        onChange={(v) => set({ ...P, naloxone: v })}
      />
      {P.naloxone === 'no' || P.naloxone === 'unsure' ? <NaloxoneInfo /> : null}
    </View>
  );
}

/** In Support, until the person says they have it. */
export function NaloxoneCard() {
  const { state: s, setState } = useLoaded();
  if (s.profile.naloxone === 'yes' || s.profile.naloxone === 'skip') return null;
  return (
    <Card testID="naloxone-card">
      <H3>Naloxone (Narcan)</H3>
      <Small>It reverses an opioid overdose. Fentanyl is in much of the supply now, so it's worth having at home.</Small>
      <NaloxoneInfo />
      <Btn kind="ghost" mini label="I have it at home" style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => setState(D.update(s, (x) => { x.profile.naloxone = 'yes'; }))} />
    </Card>
  );
}
