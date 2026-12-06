import React from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { B, Btn, Card, H1, H2, H3, Screen, Small } from '../../src/components/ui';
import { diffDays, pl } from '../../src/domain/dates';
import * as D from '../../src/domain/state';
import { useActions } from '../../src/lib/actions';
import { useLoaded } from '../../src/lib/store';
import { C, F } from '../../src/lib/theme';
import { ContributorSheet, InviteSheet, LocationSheet, PersonSheet } from '../../src/sheets/People';

const ago = (n: number) => (n <= 0 ? 'Today' : n === 1 ? 'Yesterday' : `${n} days ago`);

export default function Seven() {
  const { state: s, today, server, openSheet } = useLoaded();
  const A = useActions();
  const who = D.sevenNext(s);
  const sorted = [...s.seven].sort((a, b) => (a.last ? (b.last ? diffDays(b.last, a.last) : 1) : b.last ? -1 : 0));
  const allQuiet = s.seven.length > 0 && s.seven.every((p) => !p.last || diffDays(p.last, today) > 7);
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen testID="seven">
        <H1>The Seven</H1>
        <Small>Seven people you'll call. Practise on good days so the phone isn't a thousand pounds on a bad one.</Small>
        {who ? (
          <Card>
            <Small>Today's call</Small>
            <H3 style={{ fontSize: 22 }}>{who.n}</H3>
            <Small>{who.last ? `Last real talk: ${ago(diffDays(who.last, today)).toLowerCase()}` : 'No call logged yet'}</Small>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {who.phone ? <Btn kind="ind" label={`Call ${who.n}`} onPress={() => A.logCall(who.id, true)} style={{ flex: 1 }} /> : null}
              <Btn kind="pri" label={`I called ${who.n}`} onPress={() => A.logCall(who.id)} style={{ flex: 1 }} testID="called" />
            </View>
          </Card>
        ) : (
          <Card>
            <H3>Start your Seven</H3>
            <Small>A sponsor, a coach, family, a friend from a meeting. Add up to seven people, and Year One suggests who to call each day.</Small>
          </Card>
        )}
        {sorted.map((p) => {
          const g = p.last ? diffDays(p.last, today) : null;
          const quiet = g === null || g > 7;
          return (
            <View key={p.id} style={st.li}>
              <View style={{ flex: 1 }}>
                <B>{p.n} <Small>{p.r}</Small></B>
                <Small muted={!quiet} style={quiet ? { color: C.coralInk, fontFamily: F.semibold } : undefined}>
                  {g === null ? 'No call logged yet' : g > 7 ? `Quiet for ${pl(g, 'day')}` : ago(g)}
                </Small>
                {p.loc ? <Small>Can see your location</Small> : null}
              </View>
              <View style={{ gap: 6 }}>
                <Btn kind="ghost" mini label="Log call" onPress={() => A.logCall(p.id)} />
                <Btn kind="ghost" mini label="Edit" onPress={() => openSheet(<PersonSheet id={p.id} />)} />
              </View>
            </View>
          );
        })}
        {s.seven.length && s.seven.some((p) => !p.loc) ? (
          <Card>
            <H3>Share your location with your Seven</H3>
            <Small>
              {s.seven.every((p) => !p.loc) ? 'No one' : s.seven.filter((p) => !p.loc).map((p) => p.n).join(', ')}
              {s.seven.every((p) => !p.loc) ? ' in your Seven can see where you are yet.' : ` can't see where you are yet.`} If you go quiet on a hard day, they can check you're safe.
            </Small>
            <Btn kind="ghost" label="Show me how" onPress={() => openSheet(<LocationSheet />)} testID="loc-how" />
          </Card>
        ) : null}
        {s.seven.length < 7 ? <Btn kind="ghost" label={s.seven.length ? 'Add someone' : 'Add your first person'} onPress={() => openSheet(<PersonSheet />)} testID="add-person" /> : null}
        <Small style={{ marginTop: 12 }}>
          {allQuiet ? 'It has been more than a week since a real talk with anyone in your Seven. That is an early warning sign. One call today changes it.'
            : 'Going quiet with all seven for a week is an early warning sign. Year One notices before you do.'}
        </Small>

        <H2>Messages from your people</H2>
        <Small>Invite anyone to send encouragement, letters for your milestones, and messages for hard moments. They don't need the app or an account, just the link you send them.</Small>
        {server.contributors.map((c) => {
          const parts = [
            c.sent.postcard ? pl(c.sent.postcard, 'postcard') : '',
            c.sent.milestone ? pl(c.sent.milestone, 'milestone letter') : '',
            c.sent.hard_moment ? `${c.sent.hard_moment} for hard moments` : '',
          ].filter(Boolean);
          return (
            <View key={c.id} style={st.li}>
              <View style={{ flex: 1 }}>
                <B>{c.name} <Small>{c.relationship}</Small></B>
                <Small>{parts.join(' · ') || (c.linkActive ? 'Invite sent. Nothing yet.' : 'Link off')}</Small>
              </View>
              <Btn kind="ghost" mini label="Manage" onPress={() => openSheet(<ContributorSheet c={c} />)} />
            </View>
          );
        })}
        <Btn kind="pri" label="Invite someone" onPress={() => openSheet(<InviteSheet />)} testID="invite-btn" />
      </Screen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
});
