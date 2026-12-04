import React from 'react';
import Svg, { Circle, Defs, LinearGradient, Path, Stop, Text as SvgText } from 'react-native-svg';
import { BEAT, type Medal } from '../domain/milestones';

export function MedalIcon({ M, size = 64, dim }: { M: Medal; size?: number; dim?: boolean }) {
  const id = `g${M.m}${dim ? 'd' : ''}`;
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" opacity={dim ? 0.25 : 1} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={dim ? '#c9c9d4' : M.a} />
          <Stop offset="1" stopColor={dim ? '#8d8da0' : M.b} />
        </LinearGradient>
      </Defs>
      <Circle cx={32} cy={32} r={30} fill={`url(#${id})`} />
      <Circle cx={32} cy={32} r={23} fill="none" stroke="#fff" strokeOpacity={0.55} strokeWidth={2} />
      <Path d="M14 22a20 20 0 0 1 14-11" stroke="#fff" strokeOpacity={0.7} strokeWidth={3} fill="none" strokeLinecap="round" />
      <SvgText x={32} y={M.m < 180 ? 38 : 37} textAnchor="middle" fontWeight="800" fontSize={M.m < 180 ? 18 : 13} fill="#1b0c06" fillOpacity={0.85}>
        {M.m < 180 ? String(M.m) : M.m === 180 ? '6mo' : M.m === 270 ? '9mo' : '1yr'}
      </SvgText>
    </Svg>
  );
}

export function BeatIcon({ n, size = 112 }: { n: number; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Defs>
        <LinearGradient id="gbeat" x1="0" y1="0" x2="1" y2="1">
          <Stop offset="0" stopColor={BEAT.a} />
          <Stop offset="1" stopColor={BEAT.b} />
        </LinearGradient>
      </Defs>
      <Circle cx={32} cy={32} r={30} fill="url(#gbeat)" />
      <Path d="M32 8l5 10 11 1-8 8 2 11-10-5-10 5 2-11-8-8 11-1z" fill="#fff" fillOpacity={0.35} />
      <SvgText x={32} y={n < 100 ? 40 : 39} textAnchor="middle" fontWeight="800" fontSize={n < 100 ? 20 : 16} fill="#1b0c06" fillOpacity={0.85}>{String(n)}</SvgText>
    </Svg>
  );
}
