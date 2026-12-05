import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Share, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pl } from '../domain/dates';
import { BEAT, MEDALS } from '../domain/milestones';
import { shareText } from '../lib/share';
import { useApp } from '../lib/store';
import { C, F } from '../lib/theme';
import { BeatIcon, MedalIcon } from './Medal';
import { Btn, H2, Kicker, Small, T } from './ui';

/** The frame every sheet uses: a close button, then content that scrolls. */
export function Sheet({ children, testID }: { children: ReactNode; testID?: string }) {
  const { closeSheet } = useApp();
  return (
    <View testID={testID} style={{ flex: 1 }}>
      <View style={{ alignItems: 'flex-end' }}>
        <Btn kind="ghost" mini label="Close" onPress={closeSheet} testID="sheet-close" />
      </View>
      {children}
    </View>
  );
}

function SheetHost({ visible }: { visible: boolean }) {
  const { sheets, closeSheet } = useApp();
  const insets = useSafeAreaInsets();
  const top = sheets[sheets.length - 1];
  return (
    <Modal visible={visible && !!top} transparent animationType="slide" onRequestClose={closeSheet}>
      {/* On iPhones the keyboard would cover the lower half of a sheet (and its Save button); lift the sheet above it. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={o.scrim}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" onPress={closeSheet} />
        <View style={[o.sheet, { paddingBottom: 16 + insets.bottom }]} accessibilityViewIsModal>
          <View style={o.grab} />
          {/* Sheets underneath stay mounted (hidden), so a flow like Ride it out keeps its timer and ticks. */}
          {sheets.map((sh, i) => (
            <ScrollView
              key={i}
              keyboardShouldPersistTaps="handled"
              style={i === sheets.length - 1 ? undefined : { display: 'none' }}
              contentContainerStyle={{ padding: 18, paddingBottom: 24 }}
            >
              {sh}
            </ScrollView>
          ))}
        </View>
        {/* On phones a modal covers everything, so messages for an open sheet show inside it. */}
        <Toast />
      </KeyboardAvoidingView>
    </Modal>
  );
}

const SPARK = ['#ff6a4d', '#aebdff', '#ffffff'];

function Fireworks({ colors, duration }: { colors: string[]; duration: number }) {
  const { width, height } = useWindowDimensions();
  const bursts = useMemo(() => {
    const n = Math.round(duration / 420);
    return Array.from({ length: n }, (_, i) => ({
      x: width * (0.15 + Math.random() * 0.7),
      y: height * (0.15 + Math.random() * 0.35),
      delay: i * 420 + Math.random() * 200,
      c: colors[Math.floor(Math.random() * colors.length)],
      parts: Array.from({ length: 22 }, () => ({ a: Math.random() * Math.PI * 2, r: 40 + Math.random() * 90, white: Math.random() < 0.25 })),
    }));
  }, [colors, duration, width, height]);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {bursts.map((bu, i) => <Burst key={i} {...bu} />)}
    </View>
  );
}

function Burst({ x, y, delay, c, parts }: { x: number; y: number; delay: number; c: string; parts: { a: number; r: number; white: boolean }[] }) {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const a = Animated.timing(v, { toValue: 1, duration: 1300, delay, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== 'web' });
    a.start();
    return () => a.stop();
  }, [v, delay]);
  return (
    <>
      {parts.map((p, k) => (
        <Animated.View
          key={k}
          style={{
            position: 'absolute', left: x, top: y, width: 5, height: 5, borderRadius: 3,
            backgroundColor: p.white ? '#fff' : c,
            opacity: v.interpolate({ inputRange: [0, 0.05, 0.7, 1], outputRange: [0, 1, 0.9, 0] }),
            transform: [
              { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.cos(p.a) * p.r] }) },
              { translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, Math.sin(p.a) * p.r + 40] }) },
            ],
          }}
        />
      ))}
    </>
  );
}

function CelebrationHost() {
  const { celQ, replay, doneCelebration, state, toast } = useApp();
  const [reduce, setReduce] = useState(false);
  useEffect(() => { AccessibilityInfo.isReduceMotionEnabled().then(setReduce).catch(() => {}); }, []);
  const m = replay ? replay.m : celQ[0];
  if (m === undefined || !state) return null;
  const name = state.profile.name.trim() || 'friend';
  const isReplay = !!replay;
  let body: ReactNode;
  let colors: string[];
  if (m === 'beat') {
    const n = state.beat;
    colors = [BEAT.a, BEAT.b, ...SPARK];
    body = (
      <>
        <View style={{ alignItems: 'center' }}><BeatIcon n={n} /></View>
        <Kicker style={{ marginTop: 10, textAlign: 'center' }}>Farther than last time</Kicker>
        <Text style={o.big} accessibilityRole="header">Day {n}</Text>
        <T style={{ fontSize: 18, lineHeight: 26, textAlign: 'center' }}>Your last stretch was {pl(n - 1, 'day')}. Today you went one further. Every day from here is new ground.</T>
        <Small style={{ textAlign: 'center', marginTop: 8 }}>Congratulations, {name}. Your day-{n} brick is now coral and gold, for good.</Small>
      </>
    );
  } else {
    const M = MEDALS.find((x) => x.m === m);
    if (!M) return null;
    colors = [M.a, M.b, ...SPARK];
    body = (
      <>
        <View style={{ alignItems: 'center' }}><MedalIcon M={M} size={112} /></View>
        <Kicker style={{ marginTop: 10, textAlign: 'center', color: C.bronze }}>{M.n} milestone</Kicker>
        <Text style={o.big} accessibilityRole="header">{M.lbl}</Text>
        <T style={{ fontSize: 18, lineHeight: 26, textAlign: 'center' }}>{M.x}</T>
        <Small style={{ textAlign: 'center', marginTop: 8 }}>
          {isReplay
            ? `You earned this one, ${name}. It stays yours.`
            : `Congratulations, ${name}. Your day-${M.m} brick on the Proof Wall is now ${M.n.toLowerCase()}, for good.${state.beat === M.m ? ' It is also one day farther than your last stretch.' : ''}`}
        </Small>
      </>
    );
  }
  return (
    <Modal visible transparent animationType="fade" onRequestClose={doneCelebration}>
      <View style={o.celBg} testID="celebration">
        {reduce ? null : <Fireworks key={String(m) + isReplay} colors={colors} duration={isReplay ? 2600 : 4800} />}
        <View style={o.celCard} accessibilityViewIsModal>
          {body}
          <Btn kind="pri" label="Keep going" onPress={doneCelebration} testID="cel-close" />
          {isReplay ? null : (
            <Btn kind="ghost" label="Share with my people" onPress={() => { shareText(m === 'beat' ? `Day ${state.beat} today. That's one day farther than I've gone before.` : `I reached ${MEDALS.find((x) => x.m === m)?.lbl} sober today.`).then((r) => { if (r === 'copied') toast('Copied. Paste it into a message to your people.'); }); }} />
          )}
        </View>
      </View>
    </Modal>
  );
}

function Toast() {
  const { toastMsg } = useApp();
  const insets = useSafeAreaInsets();
  if (!toastMsg) return null;
  return (
    <View pointerEvents="none" style={[o.toastWrap, { bottom: 90 + insets.bottom }]}>
      <View style={o.toast} accessibilityLiveRegion="polite" accessibilityRole="alert">
        <Text style={o.toastT} testID="toast">{toastMsg}</Text>
      </View>
    </View>
  );
}

// iOS silently refuses to present a modal while another one is still animating out. If that happens to a
// celebration, its queue never empties and every sheet (Support included) stays hidden, so hand over between
// the sheet and the celebration only once the previous modal has had time to leave.
type Shown = 'sheet' | 'cel' | null;
function useModalHandover(want: Shown): Shown {
  const [shown, setShown] = useState<Shown>(want);
  const cur = useRef<Shown>(want);
  const hidAt = useRef(0);
  useEffect(() => {
    const set = (v: Shown) => {
      if (cur.current && v !== cur.current) hidAt.current = Date.now();
      cur.current = v;
      setShown(v);
    };
    if (want === cur.current) return;
    if (Platform.OS !== 'ios' || !want) { set(want); return; }
    if (cur.current) set(null);
    const wait = hidAt.current + 500 - Date.now();
    if (wait <= 0) { set(want); return; }
    const t = setTimeout(() => set(want), wait);
    return () => clearTimeout(t);
  }, [want]);
  return shown;
}

export function Overlays() {
  const { sheets, celQ, replay } = useApp();
  const shown = useModalHandover(celQ.length > 0 || replay ? 'cel' : sheets.length ? 'sheet' : null);
  return (
    <>
      <SheetHost visible={shown === 'sheet'} />
      {shown === 'cel' ? <CelebrationHost /> : null}
      {sheets.length ? null : <Toast />}
    </>
  );
}

export const SheetTitle = ({ kicker, title }: { kicker: string; title: string }) => (
  <>
    <Kicker>{kicker}</Kicker>
    <H2 style={{ marginTop: 4 }}>{title}</H2>
  </>
);

const o = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(20,16,60,.5)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: C.paper, borderTopLeftRadius: 30, borderTopRightRadius: 30, maxHeight: '92%', width: '100%', maxWidth: 600, alignSelf: 'center' },
  grab: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: C.line, marginTop: 10 },
  celBg: { flex: 1, backgroundColor: 'rgba(12,13,36,.86)', alignItems: 'center', justifyContent: 'center', padding: 18 },
  celCard: { backgroundColor: C.paper, borderRadius: 24, padding: 22, width: '100%', maxWidth: 420 },
  big: { fontFamily: F.heavy, fontSize: 40, lineHeight: 44, textAlign: 'center', color: C.ink, marginVertical: 6 },
  toastWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  toast: { backgroundColor: C.ink, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, maxWidth: 520 },
  toastT: { color: '#fff', fontFamily: F.semibold, fontSize: 15, lineHeight: 21 },
});
