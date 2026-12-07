import { useRouter } from 'expo-router';
import { PlusSheet, usePlusActive } from './Plus';
import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, H3, LinkBtn, Small } from '../components/ui';
import { DOW, tfmt, tmin } from '../domain/dates';
import { needsLeft, planNeeds, STAGES, type Need } from '../domain/needs';
import type { Repeat } from '../domain/types';
import * as D from '../domain/state';
import { useOrg } from '../lib/org';
import { useLoaded } from '../lib/store';
import { supabase } from '../lib/supabase';
import { C, F } from '../lib/theme';
import { AppointmentSheet } from './Aftercare';
import { CapitalSheet, useGo } from './Growth';
import { PlanFormSheet } from './PlanForms';
import { NaloxoneInfo, WarningSignsSheet } from './Weekly';

/** A suggestion from the person's treatment program, set up by its staff in the partner portal. */
export type ProgramItem = {
  id: string; kind: 'home' | 'appt' | 'svc' | 'meetings'; title: string; type: string; detail: string;
  rep: Repeat | null; days: number[]; time: string; target: number | null; note: string;
};

export async function loadProgramItems(): Promise<ProgramItem[]> {
  const { data, error } = await supabase.rpc('member_plan_items');
  if (error) return [];
  return (data as ProgramItem[]) || [];
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const itemWhen = (x: ProgramItem) => {
  if (x.kind === 'meetings') return `${x.target} a week`;
  const days = (x.days || []).map((d) => DOW[d]).join(' and ');
  const long = (x.days || []).length === 1 ? `${DAY_NAMES[x.days[0]]}s` : '';
  const rep = x.rep === 'twice' ? 'Twice a week' : x.rep === 'biweekly' ? 'Every other week' : x.rep === 'monthly' ? 'Monthly' : x.rep === 'once' ? 'Once' : long;
  return [x.rep === 'twice' ? `${rep}: ${days}` : rep, x.time, x.detail].filter(Boolean).join(' · ');
};

function NaloxoneSheet() {
  return (
    <Sheet testID="naloxone-sheet">
      <SheetTitle kicker="Your plan" title="Naloxone at home" />
      <NaloxoneInfo />
    </Sheet>
  );
}

/**
 * Build the plan for where the person is: needs based on days since their sober date (not the day they started
 * using Year One), checked against the plan they have, plus their treatment program's suggestions if they joined
 * one. Staff and the person can go through it together at discharge, on the person's phone.
 */
/** Part of Year One Plus. */
export function PlanBuilderSheet() {
  const active = usePlusActive();
  return active ? <PlanBuilderSheetInner /> : <PlusSheet feature="Your plan for where you are" />;
}

function PlanBuilderSheetInner() {
  const { state: s, today, setState, toast, openSheet, closeAll } = useLoaded();
  const { org } = useOrg();
  const router = useRouter();
  const go = useGo();
  const [items, setItems] = useState<ProgramItem[] | null>(org ? null : []);
  useEffect(() => { if (org) loadProgramItems().then(setItems); }, [org]);
  const r = planNeeds(s, today, { discharged: org?.discharged_on ?? null });
  const S = STAGES[r.stage];
  const left = needsLeft(r.needs);
  const name = org ? org.short_name || org.name : '';
  const P = s.plan;
  const added = (x: ProgramItem) =>
    x.kind === 'meetings' ? P.meet.target >= (x.target || 0)
      : x.kind === 'home' ? P.meet.home.trim().toLowerCase() === x.title.trim().toLowerCase()
        : x.kind === 'appt' ? P.ther.some((t) => !t.until && t.n.trim().toLowerCase() === x.title.trim().toLowerCase())
          : P.svc.some((t) => t.n.trim().toLowerCase() === x.title.trim().toLowerCase());
  const addItem = (x: ProgramItem) => {
    const time = tmin(x.time) !== null ? tfmt(tmin(x.time) as number) : '';
    if (x.kind === 'meetings') { setState(D.update(s, (n) => { n.plan.meet.target = Math.max(n.plan.meet.target, x.target || 3); })); toast(`Meetings: ${x.target} a week.`); return; }
    if (x.kind === 'appt') return openSheet(<AppointmentSheet preset={{ n: x.title, k: x.type, rep: x.rep || 'weekly', day: x.days?.[0], days: x.days, time, w: x.detail }} />);
    if (x.kind === 'home') return openSheet(<PlanFormSheet kind="home" preset={{ n: x.title, w: '', c: '', day: x.days?.[0], time }} />);
    return openSheet(<PlanFormSheet kind="svc" preset={{ n: x.title, w: x.detail, c: name || 'My commitment', day: x.days?.[0] ?? -1, time }} />);
  };
  const act = (n: Need) => {
    switch (n.go) {
      case 'meetings': setState(D.update(s, (x) => { x.plan.meet.target = n.set || x.plan.meet.target; })); toast(`Meetings: ${n.set} a week.`); return;
      case 'med': return openSheet(<PlanFormSheet kind="med" />);
      case 'appt': return openSheet(<AppointmentSheet />);
      case 'signs': return openSheet(<WarningSignsSheet />);
      case 'capital': return openSheet(<CapitalSheet baseline={!!org} />);
      case 'naloxone': return openSheet(<NaloxoneSheet />);
      case 'contract': closeAll(); router.navigate('/(tabs)/plan'); return undefined;
      default: return go(n.go, false);
    }
  };
  const skip = (n: Need) => setState(D.update(s, (x) => { if (n.skipped) delete x.skip[n.k]; else x.skip[n.k] = r.stage; }));
  return (
    <Sheet testID="builder">
      <SheetTitle kicker={`Day ${r.ds} · ${S.n} (${S.range.toLowerCase()})`} title="Your plan for where you are" />
      <Small>{S.x}</Small>
      <Small muted={false} style={{ marginTop: 6, fontFamily: F.semibold }}>{left ? `${left} thing${left === 1 ? '' : 's'} to put in place.` : 'Everything for this stage is in place.'} Based on your sober date, so it fits where you really are.</Small>

      {org ? (
        <>
          <H3 style={{ marginTop: 14 }}>From {name}</H3>
          <Small>Your program suggests these. Add the ones that fit, and change days and times to match your life.</Small>
          {items === null ? <Small style={{ marginTop: 6 }}>Loading…</Small> : items.length ? items.map((x) => {
            const on = added(x);
            return (
              <View key={x.id} style={st.row} testID="program-item">
                <View style={[st.ck, on && st.ckOn]}>{on ? <View style={st.tick} /> : null}</View>
                <View style={{ flex: 1 }}>
                  <Small style={{ color: C.coralInk, fontFamily: F.semibold }} muted={false}>{x.kind === 'appt' ? x.type : x.kind === 'home' ? 'Home group' : x.kind === 'meetings' ? 'Meetings' : 'Commitment'}</Small>
                  <B>{x.title}</B>
                  <Small>{itemWhen(x)}</Small>
                  {x.note ? <Small muted={false}>{x.note}</Small> : null}
                </View>
                {on ? <Small>Added</Small> : <Btn kind="ind" mini label="Add" onPress={() => addItem(x)} testID="program-item-add" />}
              </View>
            );
          }) : <Small style={{ marginTop: 6 }}>No suggestions from {name} yet.</Small>}
        </>
      ) : null}

      <H3 style={{ marginTop: 14 }}>What your plan needs now</H3>
      {r.needs.map((n) => (
        <View key={n.k} style={st.row} testID={`need-${n.k}`}>
          <View style={[st.ck, n.met && st.ckOn]}>{n.met ? <View style={st.tick} /> : null}</View>
          <View style={{ flex: 1 }}>
            <B>{n.title}</B>
            {!n.met || n.skipped ? <Small>{n.skipped ? 'Skipped for now.' : n.why}</Small> : null}
            {!n.met ? <Btn kind="ind" mini label={n.cta} style={{ marginTop: 6, alignSelf: 'flex-start' }} onPress={() => act(n)} testID={`need-${n.k}-go`} /> : null}
          </View>
          {!n.met || n.skipped ? <LinkBtn label={n.skipped ? 'Undo' : 'Not for me'} onPress={() => skip(n)} /> : null}
        </View>
      ))}
      <Small style={{ marginTop: 10 }}>Suggestions, not rules. You know your recovery. Your counselor or sponsor can help you choose.</Small>
    </Sheet>
  );
}

/** On the Plan tab (always) and on Today (early on, while a lot is missing). */
export function BuilderCard({ today: onToday }: { today?: boolean }) {
  const { state: s, today, openSheet } = useLoaded();
  const { org } = useOrg();
  const r = planNeeds(s, today, { discharged: org?.discharged_on ?? null });
  const left = needsLeft(r.needs);
  const active = usePlusActive();
  if (onToday && (!active || left < 3 || r.ds > 90 || s.days[today]?.lapse)) return null;
  const S = STAGES[r.stage];
  return (
    <Card testID={onToday ? 'builder-card-today' : 'builder-card'}>
      <B>Day {r.ds}: {S.n}</B>
      <Small>{left ? `${left} thing${left === 1 ? '' : 's'} your plan needs for this stage.` : 'Your plan has everything for this stage.'}</Small>
      <Pressable accessibilityRole="button" onPress={() => openSheet(<PlanBuilderSheet />)} style={st.go} testID="builder-open">
        <Text style={{ fontFamily: F.semibold, color: C.ink }}>{left ? 'Build my plan' : 'Review my plan'}{org ? ` with ${org.short_name || org.name}` : ''}</Text>
      </Pressable>
      {active ? null : <Small style={{ marginTop: 6 }}>Part of Year One Plus.</Small>}
    </Card>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', borderTopWidth: 1, borderTopColor: C.line, paddingVertical: 10, marginTop: 4 },
  ck: { width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: '#b9b6d8', alignItems: 'center', justifyContent: 'center', marginTop: 2 },
  ckOn: { backgroundColor: C.violet, borderColor: C.violet },
  tick: { width: 10, height: 6, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: '#fff', transform: [{ translateY: -2 }, { rotate: '-45deg' }] },
  go: { marginTop: 10, borderRadius: 999, borderWidth: 1.5, borderColor: C.violet, paddingVertical: 10, paddingHorizontal: 16, alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center' },
});
