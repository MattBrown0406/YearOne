import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import React, { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Rect, Path, Circle } from 'react-native-svg';
import { B, Bar, Btn, Card, Check, Chips, Choice, Field, H1, H2, H3, Pill, Quote, Row, Screen, Seg, Small } from '../../src/components/ui';
import { fmtShort, pl } from '../../src/domain/dates';
import { MEDALS } from '../../src/domain/milestones';
import { LIB, MATTERS, odds, PATHS } from '../../src/domain/postcards';
import * as D from '../../src/domain/state';
import { useActions } from '../../src/lib/actions';
import { sendCommunityNote } from '../../src/lib/remote';
import { standardsUrl } from '../../src/lib/config';
import { useLoaded } from '../../src/lib/store';
import { C, F, TIER } from '../../src/lib/theme';
import { LetterSheet } from '../../src/sheets/Letters';
import { ProfileSheet } from '../../src/sheets/Settings';
import { Report } from '../../src/sheets/Postcard';

type Sub = 'cards' | 'letters' | 'ladder' | 'forward';

function Stack({ draws }: { draws: { t: 's' | 'm' | 'b' }[] }) {
  const recent = draws.slice(0, 5).reverse();
  const rot = [-13, -7, -1, 5, 10];
  return (
    <Svg viewBox="0 0 320 210" width="100%" height={180} accessibilityLabel="A stack of your most recent postcards">
      {recent.map((e, k) => {
        const a = rot[k + 5 - recent.length];
        const dx = (k - (recent.length - 1) / 2) * 14;
        return (
          <G key={k} transform={`translate(${160 + dx} 112) rotate(${a})`}>
            <Rect x={-78} y={-47} width={166} height={104} rx={6} fill={C.line} />
            <Rect x={-82} y={-52} width={166} height={104} rx={6} fill={C.paper} stroke={C.line} strokeWidth={1.5} />
            <Rect x={44} y={-42} width={30} height={36} rx={2} fill={TIER[e.t][1]} />
            <Circle cx={36} cy={-14} r={15} fill="none" stroke={C.soft} strokeOpacity={0.5} strokeDasharray="4 3" />
            <Path d="M6 -40v80" stroke={C.line} strokeWidth={1.5} />
            {[0, 1, 2, 3].map((j) => <Rect key={j} x={-62} y={-14 + j * 12} width={60 + ((k * 7 + j * 13) % 34)} height={5} rx={2.5} fill={C.soft} opacity={0.35} />)}
          </G>
        );
      })}
      {recent.length ? null : <Rect x={77} y={60} width={166} height={104} rx={6} fill={C.mist} stroke={C.line} strokeDasharray="5 4" />}
    </Svg>
  );
}

function Postcards() {
  const { state: s, server, openSheet } = useLoaded();
  const A = useActions();
  const router = useRouter();
  const P = s.profile;
  const o = odds(s.level);
  const unheard = server.people.filter((m) => !s.heard[m.id]);
  const path = PATHS.find((x) => x[0] === P.path)?.[1] || '';
  const mt = P.matters.map((m) => MATTERS.find((x) => x[0] === m)?.[1].toLowerCase()).filter(Boolean);
  return (
    <>
      <Stack draws={s.draws} />
      <Text style={{ fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.ink }}>
        <Text style={{ fontFamily: F.bold }}>{pl(s.cards, 'postcard')} collected.</Text> Each kept day brings one:{' '}
        {P.people ? 'from your people, from people further along in recovery, or written by Year One for exactly where you are.'
          : 'from people further along in recovery, or written by Year One for exactly where you are. No support system needed.'}
      </Text>
      <View style={st.key}>
        {Object.values(TIER).map(([n, c]) => (
          <View key={n} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}><View style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: c }} /><Small>{n}</Small></View>
        ))}
      </View>
      <Small style={{ marginTop: 8 }}>At level {s.level}: rare {o.b}%, longer {o.m}%, short {o.s}%.</Small>
      {P.people ? (
        <Card>
          <H3>From your people</H3>
          <Small>{server.people.length ? `${pl(unheard.length, 'message')} waiting from ${new Set(unheard.map((m) => m.f)).size || 0} people.` : 'Nothing from your people yet. Invite someone, and what they send arrives on kept days.'}</Small>
          <Btn kind="ghost" label="Invite and manage my people" onPress={() => router.navigate('/(tabs)/seven')} />
        </Card>
      ) : (
        <Card>
          <H3>Your people, when you're ready</H3>
          <Small>Anyone you invite, like a sponsor, a coach or someone from a meeting, can record postcards for you too. Until then, Year One and people further along have you covered.</Small>
        </Card>
      )}
      <Card>
        <H3>Written for you</H3>
        <Small>Year One picks from {LIB.length} messages using your profile: {path}{P.meds ? ', medication' : ''}{mt.length ? `, ${mt.join(', ')}` : ''}{P.why.trim() ? ', and your own reason' : ''}.</Small>
        <Btn kind="ghost" label="Edit my profile" onPress={() => openSheet(<ProfileSheet />)} />
      </Card>
      <H2>Recent postcards</H2>
      {s.draws.length ? s.draws.slice(0, 12).map((d, k) => (
        <View key={`${d.id}${k}`} style={st.li}>
          <View style={{ width: 10, height: 34, borderRadius: 3, backgroundColor: TIER[d.t][1] }} />
          <View style={{ flex: 1 }}>
            <B>{d.f} <Small>{fmtShort(d.date)}</Small></B>
            <Small numberOfLines={1}>{d.x}</Small>
          </View>
          <Btn kind="ghost" mini label={d.audioPath ? 'Hear' : 'Read'} onPress={() => A.showCard(d)} />
        </View>
      )) : <Small>Your first postcard comes with your first kept day.</Small>}
    </>
  );
}

const SL_STARTERS = ['Today feels like…', 'I started this because…', 'By the time you read this, I hope…', 'On a hard day, remember…'];

function Letters() {
  const { state: s, server, today, setState, toast, openSheet } = useLoaded();
  const ds = D.daysSoberOn(s, today);
  const ahead = MEDALS.filter((M) => M.m > ds);
  const [x, setX] = useState('');
  const [when, setWhen] = useState<number>(ahead[0]?.m ?? -1);
  const hard = D.hardLetters(s);
  const all = D.allLetters(s, server.letters);
  return (
    <>
      <Card>
        <H3>Write to your future self</H3>
        <Small>Sealed until the day you choose. Write about today: how it feels, why you started, what you hope is different by then.</Small>
        <Field label="Your letter" multiline maxLength={1500} value={x} onChangeText={setX} testID="sl-x" />
        <Chips items={SL_STARTERS} onPick={(v) => setX((c) => (c.trim() ? `${c.trim()}\n\n` : '') + v + ' ')} />
        <Choice
          label="Open it"
          options={ahead.map((M) => [M.m, `At ${M.lbl}`] as [number, string]).concat([[-1, 'On a hard day, from Support, any time']])}
          value={when}
          onChange={setWhen}
        />
        <Btn kind="pri" label="Seal it" testID="seal" onPress={() => {
          if (!x.trim()) { toast('Write a few words first.'); return; }
          if (when > 0 && when <= ds) { toast('Pick a milestone still ahead of you.'); return; }
          setState(D.sealSelfLetter(s, when, x, today).state);
          setX('');
          toast(when < 0 ? 'Saved for a hard day. Find it under Support any time.' : `Sealed. It opens at ${MEDALS.find((M) => M.m === when)?.lbl}.`);
        }} />
      </Card>
      {hard.length ? (
        <>
          <H2>For a hard day</H2>
          {hard.map((l) => (
            <Row key={l.id} style={st.li}>
              <View style={{ flex: 1 }}><B>{l.f}</B><Small>Open it whenever you need it. It's also under Support.</Small></View>
              <Btn kind="ghost" mini label="Read it" onPress={() => openSheet(<LetterSheet id={l.id} />)} />
            </Row>
          ))}
        </>
      ) : null}
      {s.journal.length ? (
        <>
          <H2>Written in hard moments</H2>
          <Small>Private. Only you can see these.</Small>
          {[...s.journal].reverse().slice(0, 5).map((j) => (
            <View key={`${j.date}${j.x.slice(0, 20)}`} style={st.li}><View style={{ flex: 1 }}><Small>Day {j.day}</Small><Quote size={17}>{j.x}</Quote></View></View>
          ))}
        </>
      ) : null}
      <H2>Sealed letters</H2>
      <Small>Each opens on a milestone of your current run. Once opened, a letter is yours for good.</Small>
      {all.length ? all.map((l) => {
        const o = s.opened[l.id];
        const ready = !o && ds >= l.d;
        return (
          <Row key={l.id} style={st.li}>
            <View style={st.seal}><Text style={{ fontFamily: F.heavy, color: '#fff', fontSize: 13 }}>{l.d}</Text></View>
            <View style={{ flex: 1 }}>
              <B>{l.f}</B>
              <Small>{o ? `Opened at day ${o}` : ready ? 'Ready to open' : `Day ${l.d} · ${pl(l.d - ds, 'day')} to go`}</Small>
            </View>
            {o ? <Btn kind="ghost" mini label="Read again" onPress={() => openSheet(<LetterSheet id={l.id} />)} />
              : ready ? <Btn kind="pri" mini label="Open" onPress={() => openSheet(<LetterSheet id={l.id} />)} />
                : <Btn kind="ghost" mini label="Sealed" disabled />}
          </Row>
        );
      }) : <Small style={{ marginTop: 8 }}>No sealed letters yet. Write one above, or invite your people to write one for a milestone.</Small>}
    </>
  );
}

function Ladder() {
  const { state: s, today, setState, toast } = useLoaded();
  const [d, setD] = useState(30);
  const [x, setX] = useState('');
  const ds = D.daysSoberOn(s, today);
  return (
    <>
      <Small style={{ marginTop: 12 }}>Privileges and freedoms you earn back with time: the car keys, a weekend visit, your own phone plan. Agree them with your family if you like. Nothing on the ladder is money, and nothing earned is taken away for good.</Small>
      {[...s.rungs].sort((a, b) => b.d - a.d).map((r) => {
        const st2 = D.rungState(s, r.id, r.d, today);
        return (
          <Row key={r.id} style={[st.li, st2 === 'on' && { backgroundColor: C.coralTint, borderRadius: 12, paddingHorizontal: 10 }]}>
            <View style={{ flex: 1 }}>
              <Small style={{ fontFamily: F.semibold, color: C.coralInk }} muted={false}>Day {r.d}</Small>
              <B>{r.x}</B>
            </View>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Small>{st2 === 'on' ? 'Earned' : st2 === 'paused' ? 'Back after 2 weeks' : `${pl(r.d - ds, 'day')} to go`}</Small>
              <Btn kind="ghost" mini label="Remove" accessibilityLabel={`Remove ${r.x}`} onPress={() => setState(D.update(s, (n) => { n.rungs = n.rungs.filter((q) => q.id !== r.id); D.markGone(n, r.id); }))} />
            </View>
          </Row>
        );
      })}
      <Card>
        <H3>Add a rung</H3>
        <Choice options={[7, 14, 30, 60, 90, 180, 270, 365].map((n) => [n, `Day ${n}`] as [number, string])} value={d} onChange={setD} />
        <Field label="What it unlocks" placeholder="Borrow the car for errands" value={x} onChangeText={setX} maxLength={80} testID="rung-x" />
        <Btn kind="ind" label="Add to my ladder" onPress={() => {
          if (!x.trim()) { toast('Write what it unlocks.'); return; }
          setState(D.update(s, (n) => { n.rungs.push({ id: D.uid('r'), d, x: x.trim() }); if (ds >= d) n.earned[n.rungs[n.rungs.length - 1].id] = true; }));
          setX('');
        }} />
      </Card>
    </>
  );
}

const FW_CHIPS = ['It gets quieter. Not all at once, but it does.', 'Call someone before you think you need to.', 'I was sure I couldn\'t. I was wrong.'];

function Forward() {
  const { state: s, today, update, toast } = useLoaded();
  const fp = D.fwdPending(s, today);
  const ds = D.daysSoberOn(s, today);
  const [x, setX] = useState('');
  const [sign, setSign] = useState(true);
  const [reg, setReg] = useState(true);
  const [busy, setBusy] = useState(false);
  const hasReg = !!s.profile.region.trim();
  const name = sign ? s.profile.name.trim() || 'Anonymous' : 'Anonymous';
  const received = s.draws.filter((d) => d.src === 'c').slice(0, 5);
  return (
    <>
      {fp ? (
        <Card>
          <H3>Day {fp}: pass it on</H3>
          <Small muted={false}>Someone in their first week needs to hear from a person who's been there. Today, that's you.</Small>
          <Field label="Your note" multiline maxLength={240} value={x} onChangeText={setX} testID="fw-x" />
          <Check label="Sign with my first name" value={sign} onChange={setSign} />
          {hasReg && sign ? <Check label={`Include where I live (${D.regionLabel(s.profile.region)})`} value={reg} onChange={setReg} /> : null}
          <Small>Signed: {D.signature(name, sign && reg ? s.profile.region : '', ds)}</Small>
          <Chips items={FW_CHIPS} onPick={setX} />
          <Small style={{ marginTop: 8 }}>A reviewer reads every note first. Notes must follow the <Text style={{ color: C.coralInk, textDecorationLine: 'underline' }} onPress={() => Linking.openURL(standardsUrl()).catch(() => {})}>Community Standards</Text>.</Small>
          <Btn kind="pri" disabled={busy} label="Send to someone new" testID="fw-send" onPress={async () => {
            if (!x.trim()) { toast('Write one line first.'); return; }
            setBusy(true);
            try {
              const live = await sendCommunityNote({ body: x, signer: name, region: sign && reg ? s.profile.region : '', days: ds });
              update((cur) => D.recordSent(cur, { m: fp, x, signed: sign, withRegion: sign && reg }, today));
              setX('');
              toast(live ? "Sent. It's live now and can reach someone in their first week." : 'Sent. Once a reviewer approves it, it reaches someone in their first week.');
            } catch (e) {
              toast(e instanceof Error && e.message ? e.message : "Couldn't send. Check your connection.");
            } finally { setBusy(false); }
          }} />
        </Card>
      ) : (
        <Card><Small>Pass it on opens on days 7, 14, 21, 30, 42, 60, 90, 120, 180, 270 and 365. You can also send a note any time from Write it out, under Support.</Small></Card>
      )}
      <Card>
        <H3>{pl(s.sent.length, 'note')} sent</H3>
        <Small>Each one goes to one person in their first week, after a reviewer reads it.</Small>
        <View style={{ marginTop: 10 }}>
          <Row><B>Lighthouse mentoring</B><Pill label="Coming soon" tone="due" /></Row>
          <Small>A planned way to give back after 6 months: a steady peer who checks in once a week with someone in their first 30 days. Every Lighthouse will be screened, trained and supervised before they're matched with anyone.</Small>
          <Bar pct={Math.min(100, (ds / 180) * 100)} />
          <Small>{ds >= 180 ? "You've reached 6 months." : `${pl(180 - ds, 'day')} to 6 months`}</Small>
        </View>
      </Card>
      {s.sent.length ? (
        <>
          <H2>Notes you sent</H2>
          {[...s.sent].reverse().map((n) => (
            <View key={n.id} style={st.li}><View style={{ flex: 1 }}><Quote size={17}>{n.x}</Quote><Small>{D.signature(n.n, n.g, n.d)}</Small></View></View>
          ))}
        </>
      ) : null}
      {received.length ? (
        <>
          <H2>Notes passed on to you</H2>
          {received.map((c) => (
            <View key={`${c.id}${c.date}`} style={st.li}><View style={{ flex: 1 }}><Quote size={17}>{c.x}</Quote><Small>{[c.f, c.r].filter(Boolean).join(' · ')}</Small><Report id={c.id} /></View></View>
          ))}
        </>
      ) : null}
    </>
  );
}

export default function Rewards() {
  const params = useLocalSearchParams<{ sub?: string }>();
  const router = useRouter();
  const [sub, setSub] = useState<Sub>('cards');
  // A link like Today's "Write it" opens a section once, then the param is cleared so it works every time.
  useFocusEffect(useCallback(() => {
    if (params.sub && ['cards', 'letters', 'ladder', 'forward'].includes(params.sub)) {
      setSub(params.sub as Sub);
      router.setParams({ sub: undefined });
    }
  }, [params.sub, router]));
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <Screen testID="rewards">
        <H1>Rewards</H1>
        <Small>Earned with kept days. Nothing here can be bought.</Small>
        <Seg options={[['cards', 'Postcards'], ['letters', 'Letters'], ['ladder', 'Ladder'], ['forward', 'Pass it on']]} value={sub} onChange={setSub} />
        {sub === 'cards' ? <Postcards /> : sub === 'letters' ? <Letters /> : sub === 'ladder' ? <Ladder /> : <Forward />}
      </Screen>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  key: { flexDirection: 'row', gap: 14, marginTop: 10 },
  li: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  seal: { width: 42, height: 42, borderRadius: 21, backgroundColor: C.bronze, alignItems: 'center', justifyContent: 'center' },
});
