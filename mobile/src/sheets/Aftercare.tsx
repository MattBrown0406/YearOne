import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Choice, Field, H3, Row, Small } from '../components/ui';
import { addDays, diffDays, DOW, fmtShort, fmtUS, parse, parseUS, tfmt, tmin, toStr, type DateStr } from '../domain/dates';
import { APPT_TYPES, apptsOn, current, DONE, endAppointment, EXCUSED, isTreatment, MISSED, nextOn, repeatLabel, REPEATS, saveAppointment, unanswered } from '../domain/plan';
import * as D from '../domain/state';
import type { Repeat, Therapy } from '../domain/types';
import { useActions } from '../lib/actions';
import { PlusSheet, usePlusActive } from './Plus';
import { groupText } from '../lib/sms';
import { useLoaded } from '../lib/store';
import { C, F } from '../lib/theme';

const DAYS = DOW.map((d, i) => [i, d] as [number, string]);
const normTime = (t: string) => { const v = tmin(t); return v === null ? null : tfmt(v); };

/** A preset from a treatment program's list, or from the plan builder. */
export type ApptPreset = { n?: string; k?: string; rep?: Repeat; day?: number; days?: number[]; time?: string; w?: string };

/** Add or edit an appointment: therapy, IOP, psychiatry, probation… once, weekly, twice a week, every other week or monthly. */
export function AppointmentSheet({ preset, edit }: { preset?: ApptPreset; edit?: Therapy }) {
  const { state: s, today, setState, toast, closeSheet } = useLoaded();
  const p = edit || preset || {};
  const [n, setN] = useState(p.n || '');
  const [k, setK] = useState(p.k && APPT_TYPES.includes(p.k) ? p.k : 'Therapy');
  const [rep, setRep] = useState<Repeat>((p.rep as Repeat) || 'weekly');
  const [day, setDay] = useState(p.day ?? 2);
  const [day2, setDay2] = useState(p.days?.[1] ?? 4);
  const [date, setDate] = useState(edit?.date ? fmtUS(edit.date) : '');
  const [time, setTime] = useState(p.time || '');
  const [w, setW] = useState(p.w || '');
  const needsDate = rep === 'once' || rep === 'biweekly' || rep === 'monthly';
  const save = () => {
    if (!n.trim()) { toast('Give it a name, like "Therapy with Dr. Alvarez".'); return; }
    const tm = normTime(time);
    if (!tm) { toast('Add a time, like 4:30 pm.'); return; }
    let d: DateStr | undefined;
    if (needsDate) {
      const v = parseUS(date.trim());
      if (!v) { toast(rep === 'once' ? 'Add the date, like 03/14/2026.' : 'Add the date of the first one, like 03/14/2026.'); return; }
      d = v;
    }
    if (rep === 'twice' && day === day2) { toast('Pick two different days.'); return; }
    const x: Therapy = {
      id: edit?.id || D.uid('t'),
      n: n.trim(), k, rep, time: tm, w: w.trim(),
      day: rep === 'weekly' || rep === 'twice' ? day : d ? parse(d).getDay() : day,
      ...(rep === 'twice' ? { days: [day, day2].sort((a, b) => a - b) } : {}),
      ...(d ? { date: d } : {}),
      // Counts from today, or from its date if that's earlier (logging one that already happened).
      from: edit?.from && diffDays(edit.from, today) > 0 ? edit.from : d && diffDays(d, today) > 0 ? d : today,
    };
    setState(D.update(s, (nx) => saveAppointment(nx, x, today, edit)));
    closeSheet();
    const next = nextOn(x, today);
    toast(next ? `Saved. Next one ${next === today ? 'today' : fmtShort(next)}.` : 'Saved to your plan.');
  };
  return (
    <Sheet testID="form-appt">
      <SheetTitle kicker="Your plan" title={edit ? 'Edit appointment' : 'Add an appointment'} />
      <Small>Therapy, IOP, a prescriber, probation: anything on your aftercare plan. After each one, Year One asks "Did you go?"</Small>
      <Field label="What is it?" placeholder="Therapy with Dr. Alvarez" value={n} onChangeText={setN} maxLength={50} testID="f-name" />
      <Choice label="Type" options={APPT_TYPES.map((t) => [t, t] as [string, string])} value={k} onChange={setK} />
      <Choice label="How often" options={REPEATS} value={rep} onChange={setRep} />
      {rep === 'weekly' ? <Choice label="Day" options={DAYS} value={day} onChange={setDay} /> : null}
      {rep === 'twice' ? (
        <>
          <Choice label="First day" options={DAYS} value={day} onChange={setDay} />
          <Choice label="Second day" options={DAYS} value={day2} onChange={setDay2} />
        </>
      ) : null}
      {needsDate ? <Field label={rep === 'once' ? 'Date' : 'Date of the first one'} placeholder="MM/DD/YYYY" value={date} onChangeText={setDate} maxLength={10} testID="f-date" /> : null}
      <Field label="Time" placeholder="4:30 pm" value={time} onChangeText={setTime} maxLength={20} testID="f-time" />
      <Field label="Where (optional)" placeholder="Riverside Clinic, or Online" value={w} onChangeText={setW} maxLength={60} />
      {k === 'Probation or parole' || k === 'Court' ? <Small style={{ marginTop: 8 }}>Kept on your phone for your own accountability. Never shared with a treatment program.</Small> : null}
      <Btn kind="pri" label="Save" onPress={save} testID="f-save" />
      {edit ? (
        <Btn kind="ghost" label="Remove from my plan" onPress={() => {
          setState(D.update(s, (nx) => endAppointment(nx, edit.id, today)));
          closeSheet();
          toast('Removed from your plan. Past answers stay in your record.');
        }} />
      ) : null}
    </Sheet>
  );
}

/** "Did you go?" for one appointment on one day. */
export function DidYouGoSheet({ date, id }: { date: DateStr; id: string }) {
  const { state: s, today, pools, setState, toast, closeSheet } = useLoaded();
  const A = useActions();
  const x = s.plan.ther.find((y) => y.id === id);
  const [missed, setMissed] = useState(false);
  if (!x) return null;
  const v = s.plog[date]?.[id];
  const warnTo = s.seven.find((p) => p.id === (s.contract.warn || s.contract.call));
  const answer = (a: 'went' | 'moved' | 'missed' | null) => {
    const r = D.answerAppointment(s, date, id, a, today, pools);
    setState(r.state);
    if (a === 'missed' && warnTo?.phone) { setMissed(true); return; }
    closeSheet();
    if (r.effect.card) A.showCard(r.effect.card, r.effect.why);
    else if (r.effect.toast) toast(r.effect.toast);
  };
  if (missed && warnTo) {
    return (
      <Sheet testID="appt-missed">
        <SheetTitle kicker="Accountability" title={`Let ${warnTo.n} know?`} />
        <Small>Your Contract says you'd tell {warnTo.n} when things slide. A missed appointment is worth a text. Then book the next one.</Small>
        <Btn kind="ind" label={`Text ${warnTo.n}`} testID="appt-tell" onPress={() => {
          groupText([warnTo.phone], `Hi, it's ${s.profile.name.trim() || 'me'}. I missed my ${x.k.toLowerCase()} appointment ${date === today ? 'today' : `on ${fmtShort(date)}`}. I'm booking the next one. Can you check in with me this week?`);
          closeSheet();
        }} />
        <Btn kind="ghost" label="Not now" onPress={() => { closeSheet(); toast('Noted. Can you book the next one today?'); }} />
      </Sheet>
    );
  }
  return (
    <Sheet testID="did-you-go">
      <SheetTitle kicker={`${x.k} · ${date === today ? 'today' : fmtShort(date)}, ${x.time}`} title="Did you go?" />
      <B>{x.n}</B>
      {x.w ? <Small>{x.w}</Small> : null}
      <Btn kind="ind" label="I went" onPress={() => answer('went')} testID="appt-went" />
      <Btn kind="ghost" label="It was moved or cancelled" onPress={() => answer('moved')} testID="appt-moved" />
      <Btn kind="ghost" label="I didn't go" onPress={() => answer('missed')} testID="appt-missed-btn" />
      {v !== undefined ? <Btn kind="ghost" mini label="Clear my answer" style={{ marginTop: 10, alignSelf: 'flex-start' }} onPress={() => answer(null)} /> : null}
      <Small style={{ marginTop: 10 }}>Moved or cancelled by them doesn't count against you. Honest answers are what make this useful.</Small>
    </Sheet>
  );
}

/** On Today: appointments from the last two days nobody answered yet. */
export function UnansweredCard() {
  const { state: s, today, openSheet } = useLoaded();
  const list = unanswered(s, today);
  if (!list.length || s.days[today]?.lapse) return null;
  return (
    <Card testID="unanswered">
      <H3>Did you make it?</H3>
      {list.map(({ date, x }) => (
        <Row key={`${date}${x.id}`} style={{ marginTop: 8 }}>
          <View style={{ flex: 1 }}><B>{x.n}</B><Small>{date === addDays(today, -1) ? 'Yesterday' : fmtShort(date)}, {x.time}</Small></View>
          <Btn kind="ghost" mini label="Answer" onPress={() => openSheet(<DidYouGoSheet date={date} id={x.id} />)} />
        </Row>
      ))}
    </Card>
  );
}

const status = (v: number | undefined, date: DateStr, today: DateStr) =>
  v === DONE ? 'went' : v === EXCUSED ? 'moved' : v === MISSED ? 'missed' : diffDays(date, today) > 0 ? 'open' : 'ahead';
const DOT: Record<string, string> = { went: '#1f8a5b', moved: '#9aa0b8', missed: '#d0402b', open: '#e0a100', ahead: '#5361b8' };
const LABEL: Record<string, string> = { went: 'Went', moved: 'Moved or cancelled', missed: "Didn't go", open: 'Not answered', ahead: 'Coming up' };

/** A month calendar of appointments, with what happened at each. Tap a day to see it and answer. */
export function AppointmentsCalendar() {
  const active = usePlusActive();
  return active ? <CalendarInner /> : <CalendarLocked />;
}

function CalendarLocked() {
  const { openSheet } = useLoaded();
  return (
    <Card testID="calendar-locked">
      <B>Calendar</B>
      <Small>Every appointment by month, with what happened at each. Part of Year One Plus. Your appointments, reminders and "Did you go?" stay free.</Small>
      <Btn kind="ghost" mini label="See Plus" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={() => openSheet(<PlusSheet feature="The calendar" />)} />
    </Card>
  );
}

function CalendarInner() {
  const { state: s, today, openSheet } = useLoaded();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [pick, setPick] = useState<DateStr>(today);
  const first = `${month}-01`;
  const lead = parse(first).getDay();
  const n = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const cells: (DateStr | null)[] = [...Array(lead).fill(null), ...Array.from({ length: n }, (_, i) => addDays(first, i))];
  while (cells.length % 7) cells.push(null);
  const shift = (k: number) => { const d = parse(first); d.setMonth(d.getMonth() + k); setMonth(toStr(d).slice(0, 7)); };
  const day = apptsOn(s, pick);
  const title = parse(first).toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  return (
    <Card testID="calendar">
      <Row>
        <Btn kind="ghost" mini label="‹" accessibilityLabel="Previous month" onPress={() => shift(-1)} />
        <H3>{title}</H3>
        <Btn kind="ghost" mini label="›" accessibilityLabel="Next month" onPress={() => shift(1)} />
      </Row>
      <View style={st.grid}>
        {DOW.map((d) => <Text key={d} style={st.dow}>{d[0]}</Text>)}
        {cells.map((d, i) => {
          if (!d) return <View key={`e${i}`} style={st.cell} />;
          const items = apptsOn(s, d);
          const on = d === pick;
          return (
            <Pressable key={d} style={[st.cell, on && st.cellOn, d === today && st.today]} onPress={() => setPick(d)} accessibilityRole="button"
              accessibilityLabel={`${parse(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}${items.length ? `, ${items.length} appointment${items.length === 1 ? '' : 's'}` : ''}`} testID={`cal-${d}`}>
              <Text style={[st.num, on && { color: '#fff' }]}>{Number(d.slice(8))}</Text>
              <View style={{ flexDirection: 'row', gap: 2, height: 6 }}>
                {items.slice(0, 3).map(({ x, v }) => <View key={x.id} style={[st.dot, { backgroundColor: on ? '#fff' : DOT[status(v, d, today)] }]} />)}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ marginTop: 10 }}>
        <B>{pick === today ? 'Today' : parse(pick).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' })}</B>
        {day.length ? day.map(({ x, v }) => {
          const st0 = status(v, pick, today);
          const canAnswer = diffDays(pick, today) >= 0 && diffDays(s.startDate, pick) >= 0;
          return (
            <Row key={x.id} style={{ marginTop: 8 }}>
              <View style={{ flex: 1 }}>
                <Small style={{ color: C.coralInk, fontFamily: F.semibold }} muted={false}>{x.k}</Small>
                <B>{x.n}</B>
                <Small>{[x.time, x.w].filter(Boolean).join(' · ')}</Small>
                <Small muted={false} style={{ color: DOT[st0], fontFamily: F.semibold }}>{LABEL[st0]}</Small>
              </View>
              {canAnswer ? <Btn kind={st0 === 'open' ? 'ind' : 'ghost'} mini label={v === undefined ? 'Did you go?' : 'Change'} onPress={() => openSheet(<DidYouGoSheet date={pick} id={x.id} />)} /> : null}
            </Row>
          );
        }) : <Small style={{ marginTop: 4 }}>No appointments.</Small>}
      </View>
    </Card>
  );
}

/** The appointment list on the Plan tab. */
export function AppointmentsList() {
  const { state: s, today, openSheet } = useLoaded();
  return (
    <>
      {s.plan.ther.filter((x) => current(x)).map((x) => {
        const next = nextOn(x, today);
        const done = x.rep === 'once' && !next;
        return (
          <Pressable key={x.id} style={st.li} onPress={() => openSheet(<AppointmentSheet edit={x} />)} accessibilityRole="button" accessibilityLabel={`Edit ${x.n}`} testID="appt-row">
            <View style={{ flex: 1 }}>
              <Small style={{ color: C.coralInk, fontFamily: F.semibold }} muted={false}>{x.k}{isTreatment(x) ? '' : ' · just for you'}</Small>
              <B>{x.n}</B>
              <Small>{repeatLabel(x)}, {x.time}{x.w ? ` · ${x.w}` : ''}</Small>
              <Small>{done ? 'Done' : next ? `Next: ${next === today ? 'today' : fmtShort(next)}` : ''}</Small>
            </View>
            <Text style={{ color: C.soft, fontSize: 22 }}>›</Text>
          </Pressable>
        );
      })}
    </>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 8 },
  dow: { width: `${100 / 7}%`, textAlign: 'center', fontFamily: F.semibold, fontSize: 12, color: C.soft, paddingVertical: 4 },
  cell: { width: `${100 / 7}%`, aspectRatio: 1, alignItems: 'center', justifyContent: 'center', borderRadius: 10, gap: 2 },
  cellOn: { backgroundColor: C.violet },
  today: { borderWidth: 1.5, borderColor: C.coral },
  num: { fontFamily: F.semibold, fontSize: 14, color: C.ink },
  dot: { width: 6, height: 6, borderRadius: 3 },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line, minHeight: 54 },
});

