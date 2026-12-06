import { Tabs } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { useApp } from '../../src/lib/store';
import { useBrand } from '../../src/lib/brand';
import { supabase } from '../../src/lib/supabase';
import { StrikeSheet, type Strike } from '../../src/sheets/Strike';
import { C, F, shadow } from '../../src/lib/theme';

const ICONS: Record<string, (c: string) => React.ReactNode> = {
  index: (c) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={12} cy={12} r={4} />
      <Path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </Svg>
  ),
  rewards: (c) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={3} y={6} width={18} height={13} rx={2} />
      <Path d="M3 8l9 6 9-6" />
    </Svg>
  ),
  seven: (c) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round">
      <Circle cx={9} cy={8} r={3.2} />
      <Path d="M3 20c.6-3.4 3-5.5 6-5.5s5.4 2.1 6 5.5" />
      <Circle cx={17} cy={9} r={2.6} />
      <Path d="M16.5 14.6c2.4.2 4 1.9 4.5 4.9" />
    </Svg>
  ),
  year: (c) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round">
      <Rect x={3} y={5} width={18} height={16} rx={2} />
      <Path d="M3 10h18M8 3v4M16 3v4" />
    </Svg>
  ),
  plan: (c) => (
    <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke={c} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M9 5h11M9 12h11M9 19h11" />
      <Path d="M3.5 5l1.5 1.5L7.5 4M3.5 12l1.5 1.5 2.5-2.5M3.5 19l1.5 1.5 2.5-2.5" />
    </Svg>
  ),
};

export default function TabsLayout() {
  const { state, session, openSheet } = useApp();
  const brand = useBrand();
  // A fixed tab bar height must include the home indicator inset, or the icons and labels are squeezed on iPhones.
  const insets = useSafeAreaInsets();
  // After a suspension ends, show the message that broke the Community Standards, once.
  const checked = useRef('');
  useEffect(() => {
    const uid = session?.user.id;
    if (!state || !uid || checked.current === uid) return;
    checked.current = uid;
    supabase
      .from('member_strikes')
      .select('id, note_body, created_at')
      .is('acknowledged_at', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .then(({ data }) => {
        const k = data?.[0] as Strike | undefined;
        // A suspended member's access token can outlive the ban by up to an hour; only say "restored" once the 24 hours are up.
        if (k && Date.now() >= Date.parse(k.created_at) + 24 * 3600e3) openSheet(<StrikeSheet strike={k} />);
      }, () => {});
  }, [state, session, openSheet]);
  return (
    <Tabs
      // The tabs stay mounted (so a link straight to /plan opens Plan); each screen waits for the account to load.
      screenLayout={({ children }) => (state ? children : <View style={{ flex: 1, backgroundColor: C.paper }} />)}
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: brand.tint,
        tabBarInactiveTintColor: '#8a8cab',
        tabBarLabelStyle: { fontFamily: F.bold, fontSize: 12 },
        tabBarStyle: { borderTopWidth: 0, backgroundColor: C.paper, height: 64 + insets.bottom, paddingTop: 6, ...shadow },
        tabBarIcon: ({ color }) => ICONS[route.name]?.(String(color)) ?? null,
        sceneStyle: { backgroundColor: C.bg },
      })}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="rewards" options={{ title: 'Rewards' }} />
      <Tabs.Screen name="seven" options={{ title: 'Seven' }} />
      <Tabs.Screen name="year" options={{ title: 'Year' }} />
      <Tabs.Screen name="plan" options={{ title: 'Plan' }} />
    </Tabs>
  );
}
