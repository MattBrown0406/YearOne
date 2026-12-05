import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { addDays, diffDays, pl, type DateStr } from '../domain/dates';
import { BEAT, MEDALS } from '../domain/milestones';
import { foundation, laidInRun, medalEarned, runBricks } from '../domain/state';
import type { AppState } from '../domain/types';
import { isBig, stoneUnits, wallRows } from '../domain/wall';
import { C, F } from '../lib/theme';

const Grad = ({ a, b, id }: { a: string; b: string; id: string }) => (
  <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 10 10">
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
        <Stop offset="0" stopColor={a} />
        <Stop offset="1" stopColor={b} />
      </LinearGradient>
    </Defs>
    <Rect x={0} y={0} width={10} height={10} fill={`url(#${id})`} />
  </Svg>
);

function Brick({ s, k, today }: { s: AppState; k: number; today: DateStr }) {
  const date = addDays(s.soberDate, k - 1);
  const d = s.days[date] || {};
  const future = diffDays(today, date) > 0;
  const isToday = date === today;
  const M = MEDALS.find((x) => x.m === k);
  const got = !!M && medalEarned(s, k);
  const beat = !!s.beat && k === s.beat;
  const gotBeat = beat && !!s.cel[`beat@${s.soberDate}`];
  const big = isBig(k);
  const cap = k === 365;
  const st: (object | false | null)[] = [b.brick, big && b.big, cap && b.cap];
  if (future) st.push(b.future);
  else if (d.lapse) st.push({ backgroundColor: C.ink });
  else if (laidInRun(s, date)) st.push({ backgroundColor: C.coralSoft });
  else if (!isToday) st.push(b.missed);
  if (M && !got) st.push(b.mk, future && { backgroundColor: C.bronzeTint });
  if (beat && !M) st.push(gotBeat ? null : b.rb);
  if (beat && M) st.push(b.rec);
  if (isToday) st.push(b.today);
  const label = M || beat ? String(k) : null;
  return (
    <View style={st as object[]}>
      {got && M ? <Grad a={M.a} b={M.b} id={`w${k}`} /> : gotBeat && !M ? <Grad a={BEAT.a} b={BEAT.b} id="wbeat" /> : null}
      {label ? (
        <Text style={[b.num, { color: got || gotBeat ? C.onCoral : beat && !M ? C.coralInk : C.bronze }, cap && { fontSize: 11 }]}>{label}</Text>
      ) : null}
    </View>
  );
}

/** The Proof Wall, built from the ground up: one brick per day of the current run, 365 on top. */
export function Wall({ s, today }: { s: AppState; today: DateStr }) {
  const rows = wallRows();
  const n = runBricks(s, today);
  const f = foundation(s);
  return (
    <View>
      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={`Proof wall, built from the ground up: ${pl(n, 'brick')} in this wall${f ? `, on a foundation of ${f} earlier bricks` : ''}`}
        style={{ gap: 2, marginTop: 10 }}
      >
        {[...rows].reverse().map((r) => {
          const stone = stoneUnits(r);
          return (
            <View key={r[0]} style={b.row}>
              {stone ? <View style={[b.stone, { flex: stone }]} /> : null}
              {r.map((k) => <Brick key={k} s={s} k={k} today={today} />)}
              {stone ? <View style={[b.stone, { flex: stone }]} /> : null}
            </View>
          );
        })}
        <View style={b.footing} />
      </View>
      {f ? (
        <Text style={b.found}>
          This wall stands on a foundation of <Text style={{ fontFamily: F.bold, color: C.ink }}>{pl(f, 'brick')} from before</Text>.
        </Text>
      ) : null}
    </View>
  );
}

const b = StyleSheet.create({
  row: { flexDirection: 'row', gap: 2, alignItems: 'center' },
  brick: { flex: 1, height: 12, borderRadius: 2, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  big: { flex: 2, height: 16, marginVertical: -2, zIndex: 1 },
  cap: { height: 16 },
  future: { borderWidth: 1, borderColor: C.line },
  missed: { backgroundColor: C.mist, borderWidth: 1, borderColor: C.line },
  mk: { borderWidth: 1.5, borderColor: C.bronze },
  rb: { borderWidth: 1.5, borderColor: C.coral, backgroundColor: C.coralTint },
  rec: { borderWidth: 2, borderColor: C.coral },
  today: { borderWidth: 2, borderColor: C.coral },
  num: { fontFamily: F.heavy, fontSize: 10, letterSpacing: -0.3 },
  stone: { height: 12, borderRadius: 2, backgroundColor: C.stone, borderWidth: 1, borderColor: C.stoneLine },
  footing: { height: 7, borderRadius: 2, marginTop: 2, backgroundColor: '#b9bacd' },
  found: { marginTop: 10, fontSize: 14, color: C.soft, fontFamily: F.regular },
});
