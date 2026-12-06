import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { addDays, diffDays, pl, type DateStr } from '../domain/dates';
import { BEAT, MEDALS } from '../domain/milestones';
import { foundation, laidInRun, medalEarned, runBricks } from '../domain/state';
import type { AppState } from '../domain/types';
import { isBig, stoneUnits, wallRows } from '../domain/wall';
import { C, F } from '../lib/theme';

/**
 * The Proof Wall as real masonry: fired-clay bricks with square edges, granite corner stones and footing, dark
 * mortar between, and milestones set in as metal plates with the day engraved. Built to look solid and heavy:
 * every sober day is something you could lean on.
 */
export const WALL = {
  panel: '#1b1d2e', // the mortar and the shadow behind the wall
  brick: '#b9583a', brickHi: '#d97a55', brickLo: '#7e3420', // fired clay
  missed: '#45475a', missedHi: '#575a70', missedLo: '#30324a', // a day not checked in: plain block
  lapse: '#0b0c14', // a return to use: a dark block, never removed, never hidden
  granite: '#5c5f76', graniteHi: '#7a7d96', graniteLo: '#3d4055', // corners and footing
  ghost: 'rgba(255,255,255,0.045)', ghostLine: 'rgba(255,255,255,0.08)', // still to build
  today: '#f5b83d',
};

const Metal = ({ a, b, id }: { a: string; b: string; id: string }) => (
  <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 10 10">
    <Defs>
      <LinearGradient id={id} x1="0" y1="0" x2="0.35" y2="1">
        <Stop offset="0" stopColor={a} />
        <Stop offset="0.55" stopColor={b} />
        <Stop offset="1" stopColor={b} stopOpacity={0.85} />
      </LinearGradient>
    </Defs>
    <Rect x={0} y={0} width={10} height={10} fill={`url(#${id})`} />
    {/* polished top edge */}
    <Rect x={0} y={0} width={10} height={1.4} fill="#ffffff" fillOpacity={0.35} />
  </Svg>
);

/** Fired clay is never one flat colour: four close tones, fixed per day, so the wall reads as real brick. */
const CLAY: [string, string, string][] = [
  ['#b9583a', '#d97a55', '#7e3420'],
  ['#ad4f33', '#cc6e4b', '#74301c'],
  ['#c2603f', '#e0845e', '#843a23'],
  ['#a84b31', '#c76a48', '#6f2d1b'],
];
const clay = (k: number) => CLAY[(k * 7 + (k >> 2)) % CLAY.length];

/** A solid block: a lit top edge and a shadowed bottom edge make it read as carved and heavy. */
const block = (bg: string, hi: string, lo: string) => ({ backgroundColor: bg, borderTopWidth: 1.5, borderTopColor: hi, borderBottomWidth: 1.5, borderBottomColor: lo });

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
  const laid = !future && !d.lapse && laidInRun(s, date);
  const st: (object | false | null)[] = [w.brick, big && w.big, cap && w.cap];
  if (got || gotBeat) st.push(w.plate);
  else if (future) st.push(w.ghost, (M || beat) && w.ghostMark);
  else if (d.lapse) st.push({ backgroundColor: WALL.lapse });
  else if (laid) st.push(block(...clay(k)));
  else if (!isToday) st.push(block(WALL.missed, WALL.missedHi, WALL.missedLo));
  else st.push(w.ghost);
  if (isToday) st.push(w.today);
  const label = M || beat ? String(k) : null;
  const engraved = got || gotBeat;
  return (
    <View style={st as object[]}>
      {got && M ? <Metal a={M.a} b={M.b} id={`w${k}`} /> : gotBeat && !M ? <Metal a={BEAT.a} b={BEAT.b} id="wbeat" /> : null}
      {label ? (
        <Text
          style={[
            w.num,
            engraved ? w.engraved : { color: laid ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.45)' },
            cap && { fontSize: 12, letterSpacing: 2 },
          ]}
        >
          {cap ? '365 · ONE YEAR' : label}
        </Text>
      ) : null}
    </View>
  );
}

/** The Proof Wall, built from the ground up: one brick per day of the current run, the year's capstone on top. */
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
        style={w.panel}
        testID="wall"
      >
        <View style={{ gap: 2 }}>
          {[...rows].reverse().map((r) => {
            const stone = stoneUnits(r);
            return (
              <View key={r[0]} style={w.row}>
                {stone ? <View style={[w.brick, block(WALL.granite, WALL.graniteHi, WALL.graniteLo), { flex: stone }]} /> : null}
                {r.map((k) => <Brick key={k} s={s} k={k} today={today} />)}
                {stone ? <View style={[w.brick, block(WALL.granite, WALL.graniteHi, WALL.graniteLo), { flex: stone }]} /> : null}
              </View>
            );
          })}
        </View>
        <View style={[w.footing, block(WALL.granite, WALL.graniteHi, WALL.graniteLo)]}>
          <Text style={w.footText}>{f ? `FOUNDATION · ${f} DAYS FROM BEFORE` : 'FOUNDATION'}</Text>
        </View>
      </View>
      {f ? (
        <Text style={w.found}>
          This wall stands on a foundation of <Text style={{ fontFamily: F.bold, color: C.ink }}>{pl(f, 'brick')} from before</Text>.
        </Text>
      ) : null}
    </View>
  );
}

const w = StyleSheet.create({
  panel: { marginTop: 12, backgroundColor: WALL.panel, borderRadius: 14, padding: 8, paddingBottom: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', gap: 2, alignItems: 'center' },
  brick: { flex: 1, height: 13, borderRadius: 1, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  big: { flex: 2, height: 17, marginVertical: -2, zIndex: 1 },
  cap: { height: 20 },
  plate: { borderWidth: 1, borderColor: 'rgba(0,0,0,0.35)' },
  ghost: { backgroundColor: WALL.ghost, borderWidth: 1, borderColor: WALL.ghostLine },
  ghostMark: { borderColor: 'rgba(245,184,61,0.45)' },
  today: { borderWidth: 2, borderColor: WALL.today },
  num: { fontFamily: F.heavy, fontSize: 10, letterSpacing: 0.2 },
  engraved: { color: 'rgba(20,12,4,0.78)', textShadowColor: 'rgba(255,255,255,0.45)', textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 0 },
  footing: { height: 16, marginTop: 3, marginHorizontal: -8, borderRadius: 0, alignItems: 'center', justifyContent: 'center' },
  footText: { fontFamily: F.bold, fontSize: 9, letterSpacing: 1.6, color: 'rgba(255,255,255,0.55)' },
  found: { marginTop: 10, fontSize: 14, color: C.soft, fontFamily: F.regular },
});
