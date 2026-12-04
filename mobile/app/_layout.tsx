import {
  PlusJakartaSans_400Regular, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import * as Notifications from 'expo-notifications';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Overlays } from '../src/components/Overlays';
import { AppProvider, useApp } from '../src/lib/store';
import { C } from '../src/lib/theme';

const TABS = ['today', 'rewards', 'seven', 'year', 'plan'];

function Gate() {
  const { authReady, loaded, session, state } = useApp();
  const segs = useSegments();
  const router = useRouter();
  const where = segs[0] as string | undefined;
  const ready = authReady && loaded;
  useEffect(() => {
    if (!ready) return;
    if (!session) { if (where !== 'sign-in') router.replace('/sign-in'); }
    else if (!state) { if (where !== 'onboarding') router.replace('/onboarding'); }
    else if (where === 'sign-in' || where === 'onboarding' || !where) router.replace('/(tabs)');
  }, [ready, session, state, where, router]);

  // Tapping a reminder opens the tab it is about.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = Notifications.addNotificationResponseReceivedListener((r) => {
      const go = r.notification.request.content.data?.go;
      if (typeof go === 'string' && TABS.includes(go)) router.navigate(go === 'today' ? '/(tabs)' : `/(tabs)/${go}`);
    });
    return () => sub.remove();
  }, [router]);

  if (!ready) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.field }}>
        <ActivityIndicator color={C.coral} />
      </View>
    );
  }
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.paper } }} />
      <Overlays />
    </>
  );
}

export default function Root() {
  const [fonts] = useFonts({ PlusJakartaSans_400Regular, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold });
  if (!fonts) return <View style={{ flex: 1, backgroundColor: C.field }} />;
  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <AppProvider>
        <Gate />
      </AppProvider>
    </SafeAreaProvider>
  );
}
