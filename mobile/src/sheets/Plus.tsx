import React, { useEffect, useState } from 'react';
import { Linking, Platform, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Pill, Row, Small, T } from '../components/ui';
import { useOrg } from '../lib/org';
import { usePlus } from '../lib/plus';
import { useLoaded } from '../lib/store';
import { C, F } from '../lib/theme';

/** Plus is active: a subscription, a grant, or a treatment program seat (counted at once, before the server answers). */
export function usePlusActive() {
  const p = usePlus();
  const { org } = useOrg();
  return p.active || !!org;
}

export const PLUS_FEATURES: [string, string][] = [
  ['Your plan for where you are', 'What your stage of recovery needs, based on your sober date, with one tap to add it.'],
  ['Calendar', 'Every appointment by month, with what happened at each.'],
  ['Weekly review and summary', 'Your week in numbers, a win, a hard moment, next week\'s plan, and the summary you send your witness.'],
  ['Recovery capital, every month', 'Watch it grow, with what to build next. (Your first check is free.)'],
  ['Sleep from Apple Health', 'A change from your usual, noticed early. On your phone only.'],
  ['Sponsor and coach view', 'Share the numbers you choose with your sponsor or coach, on your Contract\'s terms.'],
];

export const FREE_FOREVER = 'Support, Not Alone, 988 and 911, check-ins, your day count, your plan and appointments, medication reminders, your Seven and Contract, warning signs, messages from your people and your program, and everything you\'ve earned stay free, always.';

/** The Plus screen. `feature` names what the person tapped. */
export function PlusSheet({ feature }: { feature?: string }) {
  const plus = usePlus();
  const { org } = useOrg();
  const { toast, closeSheet } = useLoaded();
  const [askHardship, setAskHardship] = useState(false);
  useEffect(() => { plus.loadProducts(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const active = plus.active || !!org;
  const src = plus.status.source;
  const until = plus.status.expires_at ? new Date(plus.status.expires_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  return (
    <Sheet testID="plus">
      <SheetTitle kicker={feature ? `${feature} is part of Plus` : 'Year One'} title="Year One Plus" />
      {active ? (
        <Card style={{ borderWidth: 2, borderColor: C.violet }} testID="plus-active">
          <Row><B>You have Plus</B><Pill label="Active" tone="ok" /></Row>
          <Small muted={false}>
            {org || src === 'program' ? `Included with ${org ? org.short_name || org.name : 'your treatment program'}.`
              : src === 'grant' ? `On us until ${until}.` : until ? `Renews or ends ${until}. Manage it in your Apple ID settings.` : ''}
          </Small>
          {src === 'apple' && Platform.OS === 'ios' ? <Btn kind="ghost" mini label="Manage subscription" style={{ marginTop: 8, alignSelf: 'flex-start' }} onPress={plus.manage} /> : null}
        </Card>
      ) : null}
      {PLUS_FEATURES.map(([t, x]) => (
        <View key={t} style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
          <T style={{ color: C.violet, fontFamily: F.bold }}>✓</T>
          <View style={{ flex: 1 }}><B>{t}</B><Small>{x}</Small></View>
        </View>
      ))}
      <Card style={{ backgroundColor: C.mintTint }}>
        <B>Always free</B>
        <Small muted={false}>{FREE_FOREVER} If Plus ends, nothing is taken away.</Small>
      </Card>

      {active ? null : !plus.canBuy ? (
        <Small style={{ marginTop: 12 }}>{Platform.OS === 'web' ? 'Plus is available in the Year One iPhone app. Once you have it, it works here too.' : 'Plus is available in the Year One iPhone app.'}</Small>
      ) : (
        <>
          {plus.products.length ? plus.products.map((p) => (
            <Btn key={p.id} kind={p.period === 'year' ? 'pri' : 'ind'} disabled={plus.busy} testID={`plus-buy-${p.period}`}
              label={`${p.intro ? `${p.intro} ` : ''}${p.price} a ${p.period}`}
              onPress={async () => { const r = await plus.buy(p.id); if (r === 'unavailable') toast("Couldn't reach the App Store. Try again."); }} />
          )) : <Small style={{ marginTop: 12 }}>Loading prices from the App Store…</Small>}
          {plus.error ? <Small muted={false} style={{ color: C.coralInk, marginTop: 8 }}>{plus.error}</Small> : null}
          <Btn kind="ghost" mini label={plus.busy ? 'One moment…' : 'Restore purchases'} disabled={plus.busy} style={{ marginTop: 10, alignSelf: 'flex-start' }}
            onPress={async () => { const ok = await plus.restore(); toast(ok ? 'Restored. Welcome back to Plus.' : 'No Plus subscription found for this Apple ID.'); }} />
          <Small style={{ marginTop: 10 }}>
            Payment is charged to your Apple ID when you confirm. It renews automatically at the same price unless you turn it off at least 24 hours before the end of the period. Manage or cancel any time in Settings, then your Apple ID, then Subscriptions.
          </Small>
        </>
      )}

      {!active && plus.status.hardship_open ? (
        askHardship ? (
          <Card>
            <B>Plus on us for 3 months</B>
            <Small muted={false}>No questions. If it's still hard in 3 months, you can ask again.</Small>
            <Btn kind="ind" mini label="Yes, please" style={{ marginTop: 8, alignSelf: 'flex-start' }} testID="plus-hardship-yes"
              onPress={async () => { try { await plus.hardship(); toast('Plus is yours for 3 months.'); closeSheet(); } catch (e) { toast(e instanceof Error ? e.message : "Couldn't do that."); } }} />
          </Card>
        ) : <Btn kind="ghost" mini label="I can't afford it right now" style={{ marginTop: 10, alignSelf: 'flex-start' }} onPress={() => setAskHardship(true)} testID="plus-hardship" />
      ) : null}

      <View style={{ flexDirection: 'row', gap: 14, marginTop: 14 }}>
        <Btn kind="ghost" mini label="Terms of use" onPress={() => Linking.openURL('https://yearoneapp.com/terms/').catch(() => {})} />
        <Btn kind="ghost" mini label="Privacy" onPress={() => Linking.openURL('https://yearoneapp.com/privacy/').catch(() => {})} />
      </View>
    </Sheet>
  );
}

/** A small marker for Plus features in lists. */
export const PlusTag = () => <Pill label="Plus" tone="bronze" />;
