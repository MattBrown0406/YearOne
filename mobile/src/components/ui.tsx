import React, { type ReactNode } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { C, F, G, shadow } from '../lib/theme';
import { useBrand } from '../lib/brand';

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
export const Kicker = ({ children, style }: TP) => { const brand = useBrand(); return <Text style={[s.kicker, { color: brand.tint }, style]}>{children}</Text>; };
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
  const brand = useBrand();
  const grad = kind === 'pri' ? brand.pri : kind === 'ind' ? brand.ind : null;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: !!disabled }}
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.btn, mini && s.mini, s[kind], grad && s.lift, disabled && { opacity: 0.5 }, pressed && { opacity: 0.85, transform: [{ scale: 0.985 }] }, style]}
    >
      {grad ? <LinearGradient colors={grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, { borderRadius: mini ? 12 : 16 }]} /> : null}
      <Text style={[s.btnT, mini && { fontSize: 14 }, kind === 'ind' && { color: brand.onInd }, kind === 'pri' && { color: brand.onPri }]}>{label}</Text>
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
      <Text style={[s.small, { color: C.soft, marginBottom: 4, fontFamily: F.semibold }]}>{label}</Text>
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

/**
 * A row of tabs. When the labels don't all fit on one line (six admin tabs on a phone), it wraps into even rows,
 * e.g. 3 + 3, instead of cutting every label down to a few letters. Label widths are measured, not guessed.
 */
export function Seg<V extends string>({ options, value, onChange }: { options: [V, string][]; value: V; onChange: (v: V) => void }) {
  const [box, setBox] = React.useState(0);
  const [label, setLabel] = React.useState<Record<string, number>>({});
  const widest = Math.max(0, ...options.map(([, l]) => label[l] ?? 0));
  const n = options.length;
  // Each tab needs its label plus 4px padding on each side; tabs are 4px apart inside 4px of padding.
  const fit = box && widest ? Math.max(1, Math.floor((box - 8 + 4) / (widest + 12 + 4))) : n;
  const rows = Math.ceil(n / Math.min(n, fit));
  const cols = Math.ceil(n / rows);
  const lines: [V, string][][] = [];
  for (let i = 0; i < n; i += cols) lines.push(options.slice(i, i + cols));
  return (
    <View style={[s.seg, { flexDirection: 'column' }]} accessibilityRole="tablist" onLayout={(e) => setBox(e.nativeEvent.layout.width)}>
      {/* Measures each label at its natural width, out of sight. */}
      <View style={s.segMeasure} pointerEvents="none" aria-hidden importantForAccessibility="no-hide-descendants">
        {options.map(([v, l]) => (
          <Text key={v} style={s.segT} onLayout={(e) => { const w = Math.ceil(e.nativeEvent.layout.width); setLabel((m) => (m[l] === w ? m : { ...m, [l]: w })); }}>{l}</Text>
        ))}
      </View>
      {lines.map((line, r) => (
        <View key={r} style={{ flexDirection: 'row', gap: 4 }}>
          {line.map(([v, l]) => (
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
          {/* Keeps tabs on a shorter last row the same width as the rows above. */}
          {Array.from({ length: cols - line.length }, (_, k) => <View key={`pad${k}`} style={{ flex: 1 }} />)}
        </View>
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

/** A progress bar: a coral-to-gold gradient unless a color is given. */
export const Bar = ({ pct, color, track = C.mist }: { pct: number; color?: string; track?: string }) => (
  <View style={[s.bar, { backgroundColor: track }]}>
    <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height: '100%', borderRadius: 5, overflow: 'hidden', backgroundColor: color }}>
      {color ? null : <LinearGradient colors={['#ff6a4d', '#ffb03d']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />}
    </View>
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
    <ScrollView testID={testID} style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={s.screen} keyboardShouldPersistTaps="handled">
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>{children}</View>
    </ScrollView>
  );
}

export const s = StyleSheet.create({
  t: { fontFamily: F.regular, fontSize: 16, lineHeight: 24, color: C.ink },
  b: { fontFamily: F.semibold, fontSize: 16, lineHeight: 24, color: C.ink },
  h1: { fontFamily: F.heavy, fontSize: 32, lineHeight: 36, letterSpacing: -0.8, color: C.ink, marginTop: 10, marginBottom: 4 },
  h2: { fontFamily: F.heavy, fontSize: 21, lineHeight: 26, letterSpacing: -0.3, color: C.ink, marginTop: 28, marginBottom: 6 },
  h3: { fontFamily: F.bold, fontSize: 17, lineHeight: 23, color: C.ink, marginBottom: 2 },
  small: { fontFamily: F.regular, fontSize: 14, lineHeight: 20, color: C.ink },
  kicker: { fontFamily: F.bold, fontSize: 13, color: C.violet, textTransform: 'uppercase', letterSpacing: 0.8 },
  quote: { fontFamily: F.quote, fontStyle: 'italic', color: C.ink },
  card: { backgroundColor: C.paper, borderRadius: 22, paddingHorizontal: 18, paddingVertical: 16, marginTop: 14, ...shadow },
  outline: { backgroundColor: C.violetTint, borderWidth: 0, shadowOpacity: 0, elevation: 0, boxShadow: 'none' } as object,
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  btn: { minHeight: 48, borderRadius: 16, paddingHorizontal: 18, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', marginTop: 10, overflow: 'hidden' },
  lift: Platform.select({ web: { boxShadow: '0 6px 16px rgba(107,63,214,.22)' }, default: {} }) as object,
  mini: { minHeight: 44, paddingHorizontal: 14, paddingVertical: 8, marginTop: 0, borderRadius: 12 },
  btnT: { fontFamily: F.bold, fontSize: 16, color: C.ink, textAlign: 'center' },
  pri: { backgroundColor: C.coral },
  ind: { backgroundColor: C.indigo },
  ghost: { backgroundColor: C.paper, borderWidth: 1.5, borderColor: C.line },
  mist: { backgroundColor: C.mist },
  link: { fontFamily: F.semibold, fontSize: 16, color: C.coralInk, textDecorationLine: 'underline' },
  input: { borderWidth: 1.5, borderColor: C.line, borderRadius: 14, paddingHorizontal: 12, minHeight: 46, fontSize: 16, fontFamily: F.regular, color: C.ink, backgroundColor: C.paper },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  chip: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 9, backgroundColor: C.mist, minHeight: 44, justifyContent: 'center' },
  chipOn: { backgroundColor: C.violetTint, borderWidth: 2, borderColor: C.violet, paddingHorizontal: 10, paddingVertical: 7 },
  seg: { flexDirection: 'row', backgroundColor: C.mist, borderRadius: 16, padding: 4, gap: 4, marginTop: 12 },
  segB: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  segOn: { backgroundColor: C.paper, ...shadow },
  segT: { fontFamily: F.semibold, fontSize: 14, color: C.soft },
  segMeasure: { position: 'absolute', left: 0, top: 0, opacity: 0, alignItems: 'flex-start' },
  check: { flexDirection: 'row', gap: 12, alignItems: 'center', paddingVertical: 8, minHeight: 44 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: C.soft, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: C.violet, borderColor: C.violet },
  tick: { width: 12, height: 7, borderLeftWidth: 3, borderBottomWidth: 3, borderColor: '#fff', transform: [{ translateY: -2 }, { rotate: '-45deg' }] },
  bar: { height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 8 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, backgroundColor: C.mist, alignSelf: 'flex-start' },
  screen: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 48 },
});
