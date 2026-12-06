import React, { useState } from 'react';
import { Sheet, SheetTitle } from '../components/Overlays';
import { Btn, Card, Choice, Field, H3, Pill, Row, Small } from '../components/ui';
import { addDays, DOW, tfmt, tmin } from '../domain/dates';
import * as D from '../domain/state';
import { useLoaded } from '../lib/store';
import { AppointmentSheet } from './Aftercare';

type Kind = 'home' | 'ther' | 'med' | 'svc';
const DAYS = DOW.map((d, i) => [i, d] as [number, string]);
const TYPES: [string, string][] = [['Therapy', 'Therapy'], ['IOP or group', 'IOP or group'], ['Psychiatry', 'Psychiatry'], ['Peer coach', 'Peer coach'], ['Other', 'Other']];

const normTime = (t: string) => { const v = tmin(t); return v === null ? null : tfmt(v); };

type Preset = { n: string; w: string; c: string; day?: number; time?: string };
export function PlanFormSheet({ kind, preset }: { kind: Kind; preset?: Preset }) {
  if (kind === 'ther') return <AppointmentSheet />;
  return <PlanForm kind={kind} preset={preset} />;
}

function PlanForm({ kind, preset }: { kind: Kind; preset?: Preset }) {
  const { state: s, today, setState, toast, closeSheet } = useLoaded();
  const P = s.plan;
  const [n, setN] = useState(preset?.n || (kind === 'home' ? P.meet.home : ''));
  const [w, setW] = useState(preset?.w || '');
  const [k, setK] = useState('Therapy');
  const [day, setDay] = useState(preset?.day ?? (kind === 'home' ? P.meet.hday : kind === 'svc' ? -1 : 2));
  const [time, setTime] = useState(preset?.time || (kind === 'home' ? P.meet.htime : kind === 'med' ? '8:00 am' : ''));
  const [supply, setSupply] = useState('30');
  const title = { home: 'Home group', ther: 'Add a session', med: 'Add medication', svc: 'Add a commitment' }[kind];
  const save = () => {
    if (!n.trim()) { toast(kind === 'home' ? 'Give your home group a name.' : 'Give it a name first.'); return; }
    const id = D.uid(kind[0]);
    if (kind === 'med') {
      const times = time.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 4).map(normTime);
      if (!times.length || times.some((x) => x === null)) { toast('Use times like 8:00 am, separated by commas.'); return; }
      const sup = parseInt(supply, 10);
      setState(D.update(s, (x) => { x.plan.meds.push({ id, n: n.trim(), times: times as string[], refill: addDays(today, Number.isFinite(sup) && sup >= 0 ? Math.min(sup, 365) : 30), from: today }); }));
    } else {
      const tm = time.trim() ? normTime(time) : '';
      if (tm === null) { toast('Use a time like 7:00 pm.'); return; }
      if (kind !== 'svc' && !tm) { toast('Add a time, like 7:00 pm.'); return; }
      setState(D.update(s, (x) => {
        if (kind === 'home') x.plan.meet = { ...x.plan.meet, home: n.trim(), hday: day, htime: tm as string };
        else if (kind === 'ther') x.plan.ther.push({ id, n: n.trim(), k, day, time: tm as string, from: today });
        else x.plan.svc.push({ id, n: n.trim(), w: w.trim(), day, time: tm as string, c: preset?.c || 'My commitment', from: today });
      }));
    }
    closeSheet();
    toast('Saved to your plan.');
  };
  return (
    <Sheet testID={`form-${kind}`}>
      <SheetTitle kicker="Your plan" title={title} />
      {kind === 'home' ? <Field label="Meeting name" value={n} onChangeText={setN} maxLength={50} testID="f-name" /> : null}
      {kind === 'ther' ? (
        <>
          <Field label="What is it?" placeholder="Therapy with Dr. Alvarez" value={n} onChangeText={setN} maxLength={50} testID="f-name" />
          <Choice label="Type" options={TYPES} value={k} onChange={setK} />
        </>
      ) : null}
      {kind === 'med' ? (
        <>
          <Field label="Name and dose" placeholder="Buprenorphine 8 mg" value={n} onChangeText={setN} maxLength={50} testID="f-name" />
          <Field label="Times each day, separated by commas" value={time} onChangeText={setTime} maxLength={60} testID="f-time" />
          <Field label="Days of supply left" value={supply} onChangeText={setSupply} keyboardType="number-pad" maxLength={3} />
          <Small style={{ marginTop: 8 }}>Take medication as your prescriber directs. Year One only reminds and records.</Small>
        </>
      ) : null}
      {kind === 'svc' ? (
        <>
          <Field label="What will you do?" placeholder="Set up chairs" value={n} onChangeText={setN} maxLength={50} testID="f-name" />
          <Field label="Where or with whom" placeholder="Sunday Morning Serenity" value={w} onChangeText={setW} maxLength={50} />
        </>
      ) : null}
      {kind !== 'med' ? (
        <>
          <Choice label="Day" options={kind === 'svc' ? ([[-1, 'Any day']] as [number, string][]).concat(DAYS) : DAYS} value={day} onChange={setDay} />
          <Field label={kind === 'svc' ? 'Time (optional)' : 'Time'} placeholder="7:00 pm" value={time} onChangeText={setTime} maxLength={20} testID="f-time" />
        </>
      ) : null}
      <Btn kind="pri" label="Save" onPress={save} testID="f-save" />
    </Sheet>
  );
}

/** Ideas for service and connection. A real Service Board with local listings is coming. */
const IDEAS: { c: string; n: string; w: string; x: string }[] = [
  { c: 'Home group', n: 'Greeter', w: 'My home group', x: "Shake hands at the door. You're the first face a newcomer sees." },
  { c: 'Home group', n: 'Set up chairs or make coffee', w: 'My home group', x: 'Arrive early, do ten minutes of work, and the room is ready.' },
  { c: 'Home group', n: 'Literature table', w: 'My home group', x: 'Keep the pamphlets stocked and point newcomers to the right one.' },
  { c: 'Carry the message', n: 'Call a newcomer', w: 'Someone in their first 30 days', x: 'A five-minute call to someone newer than you.' },
  { c: 'Community', n: 'Food bank shift', w: 'A food bank near me', x: 'A few hours with a crew, packing food for families nearby.' },
  { c: 'Community', n: 'Animal shelter', w: 'A shelter near me', x: 'Walk dogs or help with care. The dogs are always glad to see you.' },
  { c: 'Community', n: 'Community garden', w: 'A garden near me', x: 'Weeding, planting and usually a shared lunch.' },
  { c: 'Get out and connect', n: 'Sober sports or a walking group', w: 'A group near me', x: 'Move your body with people who are sober too.' },
  { c: 'Get out and connect', n: 'Recovery yoga or a gym class', w: 'A class near me', x: 'Same time each week, so people notice when you are there.' },
];

export function ServiceIdeasSheet() {
  const { replaceSheet } = useLoaded();
  return (
    <Sheet testID="ideas">
      <SheetTitle kicker="Service and connection" title="Find a commitment" />
      <Row style={{ marginTop: 4, justifyContent: 'flex-start' }}><Pill label="Service Board · Coming soon" tone="due" /></Row>
      <Small style={{ marginTop: 8 }}>Soon you'll find local listings here: service at meetings, volunteer shifts and ways to get out and connect. Until then, pick an idea and make it yours.</Small>
      {IDEAS.map((i) => (
        <Card key={i.n}>
          <Small style={{ color: '#c8401f' }}>{i.c}</Small>
          <H3>{i.n}</H3>
          <Small>{i.x}</Small>
          <Btn kind="ghost" mini label="Add to my plan" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => replaceSheet(<PlanFormSheet kind="svc" preset={{ n: i.n, w: i.w, c: i.c }} />)} />
        </Card>
      ))}
    </Sheet>
  );
}
