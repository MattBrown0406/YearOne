import React, { type ReactNode } from 'react';
import {
  Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { C, F } from '../lib/theme';

type TP = { children?: ReactNode; style?: StyleProp<TextStyle>; numberOfLines?: number; testID?: string; selectable?: boolean };

export const T = ({ children, style, numberOfLines, testID, selectable }: TP) => (
  <Text style={[s.t, style]} numberOfLines={numberOfLines} testID={testID} selectable={selectable}>{children}</Text>
);
export const B = ({ children, style }: TP) => <Text style={[s.b, style]}>{children}</Text>;
export const H1 = ({ children, style }: TP) => <Text accessibilityRole="header" style={[s.h1, style]}>{children}</Text>;
export const H2 = ({ children, style }: TP) => <Text accessibilityRole="header" style={[s.h2, style]}>{children}</Text>;
export const H3 = ({ children, style }: TP) => <Text accessibilityRole="header" style={[s.h3, style]}>{children}</Text>;
export const Small = ({ children, style, muted = true, testID }: TP & { muted?: boolean }) => (
  <Text style={[s.small, muted && { color: C.soft }, style]} testID={testID}>{children}</Text>
);
export const Kicker = ({ children, style }: TP) => <Text style={[s.kicker, style]}>{children}</Text>;
export const Quote = ({ children, style, size = 19 }: TP & { size?: number }) => (
  <Text style={[s.quote, { fontSize: size, lineHeight: size * 1.45 }, style]}>{children}</Text>
);

export const Card = ({ children, style, outline, testID }: { children?: ReactNode; style?: StyleProp<ViewStyle>; outline?: boolean; testID?: string }) => (
  <View testID={testID} style={[s.card, outline && s.outline, style]}>{children}</View>
);

export const Row = ({ children, style }: { children?: ReactNode; style?: StyleProp<ViewStyle> }) => <View style={[s.row, style]}>{children}</View>;

type BtnKind = 'pri' | 'ind' | 'ghost' | 'mist';
export function Btn({
  label, onPress, kind = 'mist', disabled, mini, style, testID, accessibilityLabel,
}: { label: string; onPress?: () => void; kind?: BtnKind; disabled?: boolean; mini?: boolean; style?: StyleProp<ViewStyle>; testID?: string; accessibilityLabel?: string }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, mini && s.mini, s[kind], disabled && { opacity: 0.5 }, pressed && { opacity: 0.8 }, style]}
    >
      <Text style={[s.btnT, mini && { fontSize: 14 }, kind === 'ind' && { color: '#fff' }, kind === 'pri' && { color: C.onCoral }]}>{label}</Text>
    </Pressable>
  );
}

export const LinkBtn = ({ label, onPress, testID, style }: { label: string; onPress: () => void; testID?: string; style?: StyleProp<ViewStyle> }) => (
  <Pressable accessibilityRole="button" testID={testID} onPress={onPress} style={[{ minHeight: 44, justifyContent: 'center' }, style]}>
    <Text style={s.link}>{label}</Text>
  </Pressable>
);

export function Field({ label, hint, style, ...p }: TextInputProps & { label: string; hint?: string }) {
  return (
    <View style={{ marginTop: 10 }}>
      <Text style={[s.small, { color: C.soft, marginBottom: 4 }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor="#9a9cb8"
        style={[s.input, p.multiline && { minHeight: 110, textAlignVertical: 'top', paddingTop: 10 }, style]}
        {...p}
      />
      {hint ? <Text style={[s.small, { color: C.soft, marginTop: 4 }]}>{hint}</Text> : null}
    </View>
  );
}

/** Tappable suggestions that add text to a field. */
export const Chips = ({ items, onPick }: { items: string[]; onPick: (x: string) => void }) => (
  <View style={s.chips}>
    {items.map((x) => (
      <Pressable key={x} accessibilityRole="button" onPress={() => onPick(x)} style={s.chip}>
        <Text style={[s.small, { color: C.ink }]}>{x}</Text>
      </Pressable>
    ))}
  </View>
);

/** A single choice shown as buttons (radio group). */
export function Choice<V extends string | number>({
  options, value, onChange, label, columns,
}: { options: [V, string][]; value: V; onChange: (v: V) => void; label?: string; columns?: number }) {
  return (
    <View style={{ marginTop: 10 }}>
      {label ? <Text style={[s.small, { color: C.soft, marginBottom: 4 }]}>{label}</Text> : null}
      <View accessibilityRole="radiogroup" style={[s.chips, { marginTop: 0 }]}>
        {options.map(([v, l]) => {
          const on = v === value;
          return (
            <Pressable
              key={String(v)}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onChange(v)}
              style={[s.chip, columns ? { width: `${100 / columns - 2}%` as `${number}%` } : null, on && s.chipOn]}
            >
              <Text style={[s.small, { color: C.ink }, on && { fontFamily: F.semibold }]}>{l}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Seg<V extends string>({ options, value, onChange }: { options: [V, string][]; value: V; onChange: (v: V) => void }) {
  return (
    <View style={s.seg} accessibilityRole="tablist">
      {options.map(([v, l]) => (
        <Pressable
          key={v}
          accessibilityRole="tab"
          accessibilityState={{ selected: v === value }}
          aria-selected={v === value}
          onPress={() => onChange(v)}
          style={[s.segB, v === value && s.segOn]}
        >
          <Text style={[s.segT, v === value && { color: C.ink }]} numberOfLines={1}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function Check({ label, sub, value, onChange, testID }: { label: string; sub?: string; value: boolean; onChange: (v: boolean) => void; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={s.check}
    >
      <View style={[s.box, value && s.boxOn]}>{value ? <View style={s.tick} /> : null}</View>
      <View style={{ flex: 1 }}>
        <Text style={s.t}>{label}</Text>
        {sub ? <Text style={[s.small, { color: C.soft }]}>{sub}</Text> : null}
      </View>
    </Pressable>
  );
}

export const Bar = ({ pct, color = C.coral, track = C.line }: { pct: number; color?: string; track?: string }) => (
  <View style={[s.bar, { backgroundColor: track }]}>
    <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', backgroundColor: color, borderRadius: 5 }} />
  </View>
);

export const Pill = ({ label, tone = 'plain' }: { label: string; tone?: 'plain' | 'ok' | 'due' | 'bronze' }) => (
  <View style={[s.pill, tone === 'ok' && { backgroundColor: '#dff3e8' }, tone === 'due' && { backgroundColor: C.coralTint }, tone === 'bronze' && { backgroundColor: C.bronze }]}>
    <Text style={[s.small, { fontFamily: F.semibold, color: tone === 'bronze' ? '#fff' : tone === 'due' ? C.coralInk : C.ink }]}>{label}</Text>
  </View>
);

export function Stepper({ value, onChange, min, max, label }: { value: number; onChange: (v: number) => void; min: number; max: number; label: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
      <Btn kind="ghost" mini label="−" accessibilityLabel={`Fewer: ${label}`} disabled={value <= min} onPress={() => onChange(Math.max(min, value - 1))} style={{ width: 44 }} />
      <Btn kind="ghost" mini label="+" accessibilityLabel={`More: ${label}`} disabled={value >= max} onPress={() => onChange(Math.min(max, value + 1))} style={{ width: 44 }} />
    </View>
  );
}

export function Screen({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <ScrollView testID={testID} style={{ flex: 1, backgroundColor: C.paper }} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>{children}</View>
    </ScrollView>
  );
}

export const s = StyleSheet.create({
  t: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.ink },
  b: { fontFamily: F.semibold, fontSize: 16, lineHeight: 24, color: C.ink },
  h1: { fontFamily: F.heavy, fontSize: 30, lineHeight: 34, letterSpacing: -0.5, color: C.ink, marginTop: 10, marginBottom: 4 },
  h2: { fontFamily: F.bold, fontSize: 20, lineHeight: 25, color: C.ink, marginTop: 26, marginBottom: 6 },
  h3: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink, marginBottom: 2 },
  small: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.ink },
  kicker: { fontFamily: F.semibold, fontSize: 14, color: C.coralInk },
  quote: { fontFamily: F.quote, fontStyle: 'italic', color: C.ink },
  card: { backgroundColor: C.mist, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 14, marginTop: 12 },
  outline: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: C.line },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  btn: { minHeight: 44, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 10, alignItems: 'center', justifyContent: 'center', marginTop: 10 },
  mini: { minHeight: 44, paddingHorizontal: 12, paddingVertical: 8, marginTop: 0 },
  btnT: { fontFamily: F.semibold, fontSize: 16, color: C.ink, textAlign: 'center' },
  pri: { backgroundColor: C.coral },
  ind: { backgroundColor: C.indigo },
  ghost: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: C.line },
  mist: { backgroundColor: C.mist },
  link: { fontFamily: F.semibold, fontSize: 16, color: C.coralInk, textDecorationLine: 'underline' },
  input: { borderWidth: 1.5, borderColor: C.line, borderRadius: 12, paddingHorizontal: 12, minHeight: 46, fontSize: 16, fontFamily: F.regular, color: C.ink, backgroundColor: C.paper },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: C.mist, minHeight: 44, justifyContent: 'center' },
  chipOn: { backgroundColor: C.coralTint, borderWidth: 2, borderColor: C.coral, paddingHorizontal: 10, paddingVertical: 7 },
  seg: { flexDirection: 'row', backgroundColor: C.mist, borderRadius: 14, padding: 4, gap: 4, marginTop: 10 },
  segB: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segOn: { backgroundColor: C.paper },
  segT: { fontFamily: F.semibold, fontSize: 14, color: C.soft },
  check: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8, minHeight: 44 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.coral, borderColor: C.coral },
  tick: { width: 12, height: 7, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: C.onCoral, transform: [{ translateY: -2 }, { rotate: '-45deg' }] },
  bar: { height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 8 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: C.mist, alignSelf: 'flex-start' },
  screen: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 48 },
});
