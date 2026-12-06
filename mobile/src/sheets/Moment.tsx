import * as Haptics from 'expo-haptics';
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Linking, Platform, Pressable, Text, View } from 'react-native';
import { Sheet, SheetTitle } from '../components/Overlays';
import { B, Btn, Card, Check, Chips, Choice, Field, H3, Quote, Small, T } from '../components/ui';
import * as M from '../domain/moment';
import * as D from '../domain/state';
import { dial } from '../lib/actions';
import { FELLOWSHIPS, fellowship, fellowshipFor, findMeetings, whenLabel, type FellowshipKey, type FindResult } from '../lib/meetings';
import { groupText } from '../lib/sms';
import { useLoaded } from '../lib/store';
import { C, F } from '../lib/theme';

// ---------------------------------------------------------------------------------------------------------------
// How strong is it? 0–10

export function Scale({ value, onChange, testID }: { value: number | null; onChange: (v: number) => void; testID?: string }) {
  return (
    <View testID={testID}>
      <View style={{ flexDirection: 'row', gap: 4, marginTop: 8 }} accessibilityRole="radiogroup">
        {Array.from({ length: 11 }, (_, n) => {
          const on = value === n;
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${n} out of 10`}
              onPress={() => onChange(n)}
              testID={testID ? `${testID}-${n}` : undefined}
              style={{ flex: 1, minHeight: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? C.violet : C.mist }}
            >
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: on ? '#fff' : C.ink }}>{n}</Text>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 }}>
        <Small>Calm</Small>
        <Small>As strong as it gets</Small>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Breathe with me: 4 seconds in, 6 out. A longer out-breath slows the heart and settles the body.

const IN = 4, OUT = 6, BREATHS = 6;
const tap = (style: Haptics.ImpactFeedbackStyle) => { if (Platform.OS !== 'web') Haptics.impactAsync(style).catch(() => {}); };

export function BreatheSheet() {
  const { closeSheet } = useLoaded();
  const [reduce, setReduce] = useState(false);
  const [buzz, setBuzz] = useState(Platform.OS !== 'web');
  const [run, setRun] = useState(0); // bumps to restart
  const [phase, setPhase] = useState<'in' | 'out' | 'done'>('in');
  const [left, setLeft] = useState(IN);
  const [breath, setBreath] = useState(1);
  const size = useRef(new Animated.Value(0.55)).current;
  const buzzRef = useRef(buzz);
  buzzRef.current = buzz;

  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {}); }, []);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const step = (n: number, ph: 'in' | 'out', sec: number) => {
      if (!alive) return;
      setBreath(n); setPhase(ph); setLeft(sec);
      if (sec === (ph === 'in' ? IN : OUT)) {
        if (buzzRef.current) tap(ph === 'in' ? Haptics.ImpactFeedbackStyle.Medium : Haptics.ImpactFeedbackStyle.Light);
        Animated.timing(size, { toValue: ph === 'in' ? 1 : 0.55, duration: (ph === 'in' ? IN : OUT) * 1000, easing: Easing.inOut(Easing.sin), useNativeDriver: Platform.OS !== 'web' }).start();
        AccessibilityInfo.announceForAccessibility?.(ph === 'in' ? 'Breathe in' : 'Breathe out');
      } else if (buzzRef.current && ph === 'in') {
        tap(Haptics.ImpactFeedbackStyle.Soft);
      }
      timer = setTimeout(() => {
        if (sec > 1) step(n, ph, sec - 1);
        else if (ph === 'in') step(n, 'out', OUT);
        else if (n < BREATHS) step(n + 1, 'in', IN);
        else { setPhase('done'); if (buzzRef.current) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); }
      }, 1000);
    };
    size.setValue(0.55);
    step(1, 'in', IN);
    return () => { alive = false; if (timer) clearTimeout(timer); size.stopAnimation(); };
  }, [run, size]);

  const D0 = 220;
  return (
    <Sheet testID="breathe">
      <SheetTitle kicker="Breathe with me" title="One minute. Slow it down." />
      <Small>In through your nose for 4. Out slowly through your mouth for 6. The longer out-breath tells your body it's safe.</Small>
      <View style={{ height: D0 + 20, alignItems: 'center', justifyContent: 'center', marginVertical: 8 }}>
        <Animated.View
          style={{
            width: D0, height: D0, borderRadius: D0 / 2, backgroundColor: C.violetTint, borderWidth: 3, borderColor: C.violet,
            transform: [{ scale: reduce ? (phase === 'in' ? 1 : 0.7) : size }],
            position: 'absolute',
          }}
        />
        <View style={{ alignItems: 'center' }} accessibilityLiveRegion="polite">
          <Text style={{ fontFamily: F.heavy, fontSize: 26, color: C.ink }} testID="breathe-phase">
            {phase === 'done' ? 'Well done' : phase === 'in' ? 'Breathe in' : 'Breathe out'}
          </Text>
          {phase === 'done' ? null : <Text style={{ fontFamily: F.bold, fontSize: 40, color: C.violet, fontVariant: ['tabular-nums'] }}>{left}</Text>}
        </View>
      </View>
      <Small style={{ textAlign: 'center' }}>{phase === 'done' ? `${BREATHS} slow breaths.` : `Breath ${breath} of ${BREATHS}`}</Small>
      {Platform.OS !== 'web' ? <Check label="Guide me with gentle taps" sub="Close your eyes and follow the vibration." value={buzz} onChange={setBuzz} /> : null}
      {phase === 'done' ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Btn kind="ghost" label="Another minute" style={{ flex: 1 }} onPress={() => setRun((r) => r + 1)} />
          <Btn kind="pri" label="Done" style={{ flex: 1 }} onPress={closeSheet} testID="breathe-done" />
        </View>
      ) : (
        <Btn kind="ghost" label="Stop" onPress={closeSheet} />
      )}
      <Small style={{ marginTop: 10 }}>Have an Apple Watch? Its Mindfulness app can guide this too, with taps on your wrist: open Mindfulness, then Breathe.</Small>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// What my experience shows me

const COST_STARTERS = [
  'The last time I used, it ended with…',
  'Someone who got hurt:',
  'What it cost me (money, work, health, trust):',
  'How the next morning felt:',
  'A promise to myself I broke:',
];
const GAIN_STARTERS = [
  'Something I have back:',
  'Someone who trusts me again:',
  'A morning I was proud of:',
  "Something I can do now that I couldn't before:",
  'Better now: my sleep, health, money or work…',
];

function ExpList({ kind, title, sub, starters, testID }: { kind: M.ExpKind; title: string; sub: string; starters: string[]; testID: string }) {
  const { state: s, setState, toast } = useLoaded();
  const [x, setX] = useState('');
  const items = s.exp[kind];
  return (
    <Card testID={testID}>
      <H3>{title}</H3>
      <Small>{sub}</Small>
      {items.map((e) => (
        <View key={e.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 8 }}>
          <T style={{ flex: 1 }}>• {e.x}</T>
          <Pressable accessibilityRole="button" accessibilityLabel={`Remove: ${e.x}`} onPress={() => setState(M.removeExp(s, kind, e.id))} hitSlop={10}>
            <Text style={{ color: C.soft, fontFamily: F.bold, fontSize: 16 }}>✕</Text>
          </Pressable>
        </View>
      ))}
      <Chips items={starters} onPick={(p) => setX((cur) => (cur.trim() ? `${cur.trim()} ${p} ` : `${p} `))} />
      <Field label={items.length ? 'Add another' : 'Write the first one'} value={x} onChangeText={setX} multiline maxLength={280} testID={`${testID}-x`} />
      <Btn
        kind="ind"
        label="Add"
        disabled={!x.trim()}
        testID={`${testID}-add`}
        onPress={() => {
          setState(M.addExp(s, kind, x));
          setX('');
          toast('Saved. It will be there in hard moments.');
        }}
      />
    </Card>
  );
}

export function ExperienceSheet() {
  const { state: s, today, server } = useLoaded();
  const fromPeople = server.contributors.reduce((t, c) => t + c.sent.postcard + c.sent.milestone + c.sent.hard_moment, 0);
  const record = M.yearEvidence(s, today, fromPeople);
  return (
    <Sheet testID="experience">
      <SheetTitle kicker="What my experience shows me" title="Your own evidence" />
      <Small>
        In a hard moment, obsessive thoughts tell a story where using will be different this time. Your experience tells the true one.
        Write it down on a clear day, in your own words, and it will be here when you need it.
      </Small>
      <ExpList kind="cost" testID="exp-cost" title="What using has cost me" sub="Be specific: what happened, who it hurt, what it took." starters={COST_STARTERS} />
      <ExpList kind="gain" testID="exp-gain" title="What staying sober has given me" sub="Big or small: what's better, what came back, who's closer." starters={GAIN_STARTERS} />
      {record.length ? (
        <Card>
          <H3>What your record shows</H3>
          <Small>From your days in Year One.</Small>
          {record.map((r) => <T key={r} style={{ marginTop: 6 }}>• {r}</T>)}
        </Card>
      ) : null}
    </Sheet>
  );
}

/** The short version, for Ride it out. */
export function ExperienceCard({ k, step }: { k: number; step?: number }) {
  const { state: s, openSheet } = useLoaded();
  const cost = M.expPick(s.exp.cost, k, 2);
  const gain = M.expPick(s.exp.gain, k, 2);
  const title = `${step ? `${step}. ` : ''}What my experience shows me`;
  if (!cost.length && !gain.length) {
    return (
      <Card testID="exp-card">
        <H3>{title}</H3>
        <Small>Write down what using has cost you and what staying sober has given you. Next time, your own words will be right here.</Small>
        <Btn kind="ghost" label="Write it now" onPress={() => openSheet(<ExperienceSheet />)} />
      </Card>
    );
  }
  return (
    <Card testID="exp-card">
      <H3>{title}</H3>
      {cost.length ? <B style={{ marginTop: 4 }}>Using cost me</B> : null}
      {cost.map((e) => <Quote key={e.id} size={16}>{e.x}</Quote>)}
      {gain.length ? <B style={{ marginTop: 8 }}>Staying sober has given me</B> : null}
      {gain.map((e) => <Quote key={e.id} size={16}>{e.x}</Quote>)}
      <Btn kind="ghost" mini label="See all of it, or add more" onPress={() => openSheet(<ExperienceSheet />)} style={{ marginTop: 8 }} />
    </Card>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Text my whole Seven

const ASKS = [
  "I'm having a hard time right now. Can you call me when you see this?",
  'Obsessive thoughts are loud tonight. Could one of you call me?',
  "Not in danger, I just need a voice. Whoever's free, please call.",
];

export function GroupTextSheet() {
  const { state: s, closeSheet, toast } = useLoaded();
  const withPhone = s.seven.filter((p) => p.phone.trim());
  const without = s.seven.filter((p) => !p.phone.trim());
  const [on, setOn] = useState<Record<string, boolean>>(() => Object.fromEntries(withPhone.map((p) => [p.id, true])));
  const [msg, setMsg] = useState(ASKS[0]);
  const picked = withPhone.filter((p) => on[p.id]);
  return (
    <Sheet testID="group-text">
      <SheetTitle kicker="Your Seven" title="Text everyone at once" />
      <Small>One message to all of them. Often the first person doesn't pick up; this way, whoever's free can call you back.</Small>
      {withPhone.length ? (
        withPhone.map((p) => <Check key={p.id} label={p.n} sub={p.r || undefined} value={!!on[p.id]} onChange={(v) => setOn({ ...on, [p.id]: v })} />)
      ) : (
        <Card><Small>No one in your Seven has a phone number yet. Add numbers on the Seven tab, then this sends to all of them in one go.</Small></Card>
      )}
      {without.length && withPhone.length ? <Small style={{ marginTop: 6 }}>No number saved for {without.map((p) => p.n).join(', ')}.</Small> : null}
      <Chips items={ASKS} onPick={setMsg} />
      <Field label="Message" value={msg} onChangeText={setMsg} multiline maxLength={300} testID="group-text-x" />
      <Btn
        kind="pri"
        label={picked.length ? `Text ${picked.length === 1 ? picked[0].n : `${picked.length} people`}` : 'Choose who to text'}
        disabled={!picked.length || !msg.trim()}
        testID="group-text-send"
        onPress={async () => {
          const ok = await groupText(picked.map((p) => p.phone), msg.trim());
          if (!ok) { toast("Couldn't open your messages app on this device."); return; }
          // Closed without sending: keep this open so they can try again.
          if (ok === 'cancelled') return;
          closeSheet();
        }}
      />
      <Small style={{ marginTop: 6 }}>Your messages app opens with this ready to send. Nothing goes out until you press send.</Small>
      <Btn kind="ghost" label="Call 988, answered any time" onPress={() => dial('988')} />
    </Sheet>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Find me an online meeting that starts soon

const WITHIN = 30;

export function FindMeetingCard({ step }: { step?: number }) {
  const { openSheet } = useLoaded();
  return (
    <Card testID="meeting-card">
      <H3>{step ? `${step}. ` : ''}Get to a meeting</H3>
      <T>Would you like me to find you an online meeting that starts soon?</T>
      <Btn kind="ind" label="Yes, find one" onPress={() => openSheet(<MeetingFinderSheet />)} testID="find-meeting" />
    </Card>
  );
}

type Step = { at: 'choose'; tried: FellowshipKey[] } | { at: 'search'; f: FellowshipKey; tried: FellowshipKey[] } | { at: 'result'; f: FellowshipKey; r: FindResult; tried: FellowshipKey[] };

export function MeetingFinderSheet() {
  const { state: s, setState } = useLoaded();
  const first = (fellowship(s.meetPref)?.key ?? fellowshipFor(s.profile.path)) as FellowshipKey | null;
  const [st, setSt] = useState<Step>(first ? { at: 'search', f: first, tried: [] } : { at: 'choose', tried: [] });
  const [pick, setPick] = useState<FellowshipKey>(first ?? 'aa');
  const [remember, setRemember] = useState(!s.meetPref);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  useEffect(() => {
    if (st.at !== 'search') return;
    let off = false;
    findMeetings(st.f, WITHIN).then((r) => { if (!off && alive.current) setSt({ at: 'result', f: st.f, r, tried: [...st.tried, st.f] }); });
    return () => { off = true; };
  }, [st]);

  const go = (f: FellowshipKey, tried: FellowshipKey[]) => {
    if (remember && s.meetPref !== f) setState(D.update(s, (x) => { x.meetPref = f; }));
    setSt({ at: 'search', f, tried });
  };
  const open = (url: string) => Linking.openURL(url).catch(() => {});

  if (st.at === 'choose') {
    const options = FELLOWSHIPS.filter((f) => !st.tried.includes(f.key));
    const sel = options.find((f) => f.key === pick)?.key ?? options[0]?.key;
    return (
      <Sheet testID="meeting-finder">
        <SheetTitle kicker="Find a meeting" title={st.tried.length ? 'Which fellowship would you like to try?' : 'Which fellowship?'} />
        {st.tried.length ? <Small>I can check AA and NA meeting times right now. For the others, I'll open their official online meeting list.</Small> : null}
        <Choice options={options.map((f) => [f.key, f.name + (f.live ? '' : ' (opens their list)')] as [FellowshipKey, string])} value={sel} onChange={setPick} />
        <Check label="Look here first next time" value={remember} onChange={setRemember} />
        <Btn kind="pri" label="Find a meeting" onPress={() => go(sel, st.tried)} testID="meeting-go" />
      </Sheet>
    );
  }

  const F0 = fellowship(st.f)!;
  if (st.at === 'search') {
    return (
      <Sheet testID="meeting-finder">
        <SheetTitle kicker="Find a meeting" title={`Looking for ${F0.short} meetings`} />
        <View style={{ alignItems: 'center', paddingVertical: 24 }}>
          <ActivityIndicator color={C.violet} />
          <Small style={{ marginTop: 10, textAlign: 'center' }}>Online meetings that start in the next {WITHIN} minutes…</Small>
        </View>
      </Sheet>
    );
  }

  const r = st.r;
  const tryOther = FELLOWSHIPS.some((f) => !st.tried.includes(f.key));
  const another = tryOther ? (
    <Card>
      <T>Would you be open to trying another fellowship?</T>
      <Btn kind="ind" label="Yes, show me others" onPress={() => setSt({ at: 'choose', tried: st.tried })} testID="meeting-other" />
    </Card>
  ) : null;

  if (r.kind === 'list') {
    return (
      <Sheet testID="meeting-finder">
        <SheetTitle kicker="Find a meeting" title={`${F0.short} meetings starting soon`} />
        {r.meetings.map((m, i) => (
          <Card key={m.url + i} testID="meeting-row">
            <H3>{m.name || `${F0.short} meeting`}</H3>
            <Small muted={false} style={{ color: C.violet, fontFamily: F.bold }}>{whenLabel(m)}</Small>
            {m.notes ? <Small style={{ marginTop: 4 }} >{m.notes}</Small> : null}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Btn kind="pri" mini label="Join" onPress={() => open(m.url)} style={{ marginTop: 8 }} />
              {m.phone ? <Btn kind="ghost" mini label="Call in" onPress={() => dial(m.phone.replace(/[^\d+,]/g, ''))} style={{ marginTop: 8 }} /> : null}
            </View>
          </Card>
        ))}
        <Small style={{ marginTop: 8 }}>From {r.source}'s public directory. Year One isn't affiliated with any fellowship; check the details when you join.</Small>
        <Btn kind="ghost" label={`See all ${F0.short} online meetings`} onPress={() => open(F0.url)} />
        <Btn kind="ghost" label="Look in another fellowship" onPress={() => setSt({ at: 'choose', tried: [st.f] })} testID="meeting-switch" />
      </Sheet>
    );
  }

  if (r.kind === 'none') {
    return (
      <Sheet testID="meeting-finder">
        <SheetTitle kicker="Find a meeting" title={`No ${F0.short} meetings in the next ${WITHIN} minutes`} />
        <T>I couldn't find a {F0.short} meeting online that starts in the next {WITHIN} minutes.</T>
        {another}
        <Btn kind="ghost" label={`See all ${F0.short} online meetings`} onPress={() => open(F0.url)} />
      </Sheet>
    );
  }

  // A list we can't read automatically: open theirs.
  return (
    <Sheet testID="meeting-finder">
      <SheetTitle kicker="Find a meeting" title={`${F0.short} online meetings`} />
      <T>
        {r.reason === 'no-feed'
          ? `${F0.short} doesn't publish its meeting times in a way I can check automatically. Their official list shows every online meeting.`
          : `I couldn't check ${F0.short} meeting times from here just now. Their official list shows the meetings starting soon.`}
      </T>
      <Btn kind="pri" label={`Open ${F0.short}'s online meetings`} onPress={() => open(F0.url)} testID="meeting-open-list" />
      {another}
    </Sheet>
  );
}
