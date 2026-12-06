import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Btn, Card, Field, H1, H2, Pill, Row, Screen, Small } from '../../src/components/ui';
import { addDays, diffDays, fmtLong, fmtShort, parseUS, pl } from '../../src/domain/dates';
import * as D from '../../src/domain/state';
import { useLoaded } from '../../src/lib/store';
import { C, F } from '../../src/lib/theme';

const PH = [
  { n: 'Landing', a: 1, b: 14, c: '#5361b8', x: 'The first two weeks. Keep every hour simple and planned: meetings, sleep, food, people.' },
  { n: 'Build', a: 15, b: 90, c: C.indigo, x: 'Routine, your Seven, sleep. The early lift fades here, and that is normal.' },
  { n: 'Prove', a: 91, b: 180, c: '#c8401f', x: "The “I've got this” stretch. Keep the meetings you'd be tempted to drop." },
  { n: 'Own', a: 181, b: 365, c: '#a8691f', x: 'Real life returns: money, relationships, holidays. Service to others.' },
];

export default function Year() {
  const { state: s, today, setState, toast } = useLoaded();
  const ds = Math.min(365, D.daysSoberOn(s, today));
  const cur = PH.find((p) => ds >= p.a && ds <= p.b) || PH[0];
  const [edit, setEdit] = useState<string | null>(null);
  const [plan, setPlan] = useState('');
  const [n, setN] = useState('');
  const [date, setDate] = useState('');
  const storms = s.storms.filter((x) => diffDays(x.date, today) <= 2).sort((a, b) => diffDays(b.date, a.date));
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen testID="year">
        <H1>Your year</H1>
        <Small>Risk isn't spread evenly across the year, so the plan isn't either.</Small>
        <View style={{ flexDirection: 'row', height: 34, borderRadius: 10, overflow: 'hidden', marginTop: 12 }} accessible accessibilityLabel={`Year phases. You are at day ${ds}, ${cur.n}.`}>
          {PH.map((p) => (
            <View key={p.n} style={{ flex: p.b - p.a + 1, backgroundColor: p.c, justifyContent: 'center', alignItems: 'center' }}>
              {p.b - p.a > 30 ? <Text style={{ color: '#fff', fontFamily: F.semibold, fontSize: 12 }}>{p.n}</Text> : null}
            </View>
          ))}
          <View style={{ position: 'absolute', top: 0, bottom: 0, width: 4, backgroundColor: '#fff', left: `${(Math.max(ds, 1) / 365) * 100}%`, marginLeft: -2 }} />
        </View>
        <Card>
          <Small>Day {ds} · {cur.n}, days {cur.a}–{cur.b}</Small>
          <Text style={{ fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.ink }}>{cur.x}</Text>
        </Card>

        <H2>Known storms</H2>
        <Small>Hard dates you can see coming: an anniversary, a payday, a visit, a holiday. A plan opens two weeks ahead.</Small>
        {storms.map((x) => {
          const g = diffDays(today, x.date);
          const has = !!x.p.trim();
          return (
            <Card key={x.id}>
              <Row>
                <View style={{ flex: 1 }}>
                  <B>{x.n}</B>
                  <Small>{fmtLong(x.date)} · {g < 0 ? `${pl(-g, 'day')} ago` : g === 0 ? 'today' : `in ${pl(g, 'day')}`}</Small>
                </View>
                <Pill label={g < 0 ? 'Passed' : has ? 'Planned' : g <= 14 ? 'Plan due' : `Opens ${fmtShort(addDays(x.date, -14))}`} tone={g < 0 ? 'plain' : has ? 'ok' : g <= 14 ? 'due' : 'plain'} />
              </Row>
              {edit === x.id ? (
                <>
                  <Field label={`Plan for ${x.n}`} multiline value={plan} onChangeText={setPlan} maxLength={1000} placeholder="Who I'll be with, which meeting I'll go to, when I'll leave, who I'll call." />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn kind="pri" label="Save plan" style={{ flex: 1 }} onPress={() => {
                      setState(D.update(s, (st) => { const t = st.storms.find((q) => q.id === x.id); if (t) t.p = plan.trim(); }));
                      setEdit(null);
                      toast('Plan saved.');
                    }} />
                    <Btn kind="ghost" label="Cancel" style={{ flex: 1 }} onPress={() => setEdit(null)} />
                  </View>
                </>
              ) : (
                <>
                  {has ? <Text style={{ fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.ink, marginTop: 6 }}>{x.p}</Text> : null}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Btn kind="ghost" mini label={has ? 'Edit plan' : 'Write the plan'} style={{ marginTop: 8 }} onPress={() => { setEdit(x.id); setPlan(x.p); }} />
                    <Btn kind="ghost" mini label="Remove" style={{ marginTop: 8 }} onPress={() => setState(D.update(s, (st) => { st.storms = st.storms.filter((q) => q.id !== x.id); D.markGone(st, x.id); }))} />
                  </View>
                </>
              )}
            </Card>
          );
        })}
        <Card>
          <B>Add a storm</B>
          <Field label="What is it?" placeholder="Anniversary, payday, a visit" value={n} onChangeText={setN} maxLength={50} testID="storm-n" />
          <Field label="When?" placeholder="MM/DD/YYYY" value={date} onChangeText={setDate} maxLength={10} testID="storm-d" />
          <Btn kind="ind" label="Add to my year" testID="storm-add" onPress={() => {
            const d = parseUS(date);
            if (!n.trim() || !d) { toast('Add a name and a date, like 07/04/2026.'); return; }
            if (diffDays(today, d) < 0) { toast('Pick a date ahead of today.'); return; }
            setState(D.update(s, (st) => { st.storms.push({ id: D.uid('s'), n: n.trim(), date: d, p: '' }); }));
            setN(''); setDate('');
            toast('Added to your year.');
          }} />
        </Card>
      </Screen>
    </SafeAreaView>
  );
}
