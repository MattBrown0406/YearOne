import {
  PlusJakartaSans_400Regular, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold, PlusJakartaSans_800ExtraBold, useFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import * as Notifications from 'expo-notifications';
import { Stack, useGlobalSearchParams, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Overlays } from '../src/components/Overlays';
import { Btn, H2, Small } from '../src/components/ui';
import { AppProvider, useApp } from '../src/lib/store';
import { OrgProvider } from '../src/lib/org';
import { PlusProvider } from '../src/lib/plus';
import { CoachSync } from '../src/lib/coach';
import { WatchSync } from '../src/lib/watch';
import { ErrorBoundary, installCrashReporting } from '../src/lib/crash';

installCrashReporting();
import { AlumniSheet } from '../src/sheets/Alumni';
import { C } from '../src/lib/theme';

const TABS = ['today', 'rewards', 'seven', 'year', 'plan'];

let pendingCheckin = '';

function Gate() {
  const { authReady, loaded, session, state, loadError, retryLoad, signOut, openSheet } = useApp();
  const segs = useSegments();
  const router = useRouter();
  const where = segs[0] as string | undefined;
  const ready = authReady && loaded;
  const lastResponse = Platform.OS === 'web' ? null : Notifications.useLastNotificationResponse();
  const params = useGlobalSearchParams<{ e?: string }>();
  // An event check-in opened before signing in (or before onboarding) is kept and finished once the account is ready.
  useEffect(() => {
    if (!ready || where !== 'checkin') return;
    if (!session || !state) pendingCheckin = String(params.e || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 20);
    else pendingCheckin = ''; // the check-in screen handles it
  }, [ready, where, params.e, session, state]);
  useEffect(() => {
    if (!ready || loadError || !session || !state || !pendingCheckin || where !== '(tabs)') return;
    const code = pendingCheckin;
    pendingCheckin = '';
    router.push(`/checkin?e=${code}` as never);
  }, [ready, loadError, session, state, where, router]);
  useEffect(() => {
    if (!ready || loadError) return;
    if (!session) { if (where !== 'sign-in' && where !== 'partners' && where !== 'coach') router.replace('/sign-in'); } // the partner and coach pages have their own sign-in
    else if (where === 'admin' || where === 'partners' || where === 'centers' || where === 'coach') return; // the portals work without app state
    else if (!state) { if (where !== 'onboarding') router.replace('/onboarding'); }
    // The bare / route redirects itself (app/index.tsx); deep links like /plan or /admin are left alone.
    else if (where === 'sign-in' || where === 'onboarding') router.replace('/(tabs)');
  }, [ready, session, state, where, router, loadError]);

  // Tapping a reminder opens the tab it is about, including when the tap started the app.
  useEffect(() => {
    if (!lastResponse || !state || where !== '(tabs)') return;
    const go = lastResponse.notification.request.content.data?.go;
    Notifications.clearLastNotificationResponse();
    if (go === 'alumni') {
      // An update, event or reply from the person's treatment program: open the alumni community on that tab.
      const tab = lastResponse.notification.request.content.data?.tab;
      router.navigate('/(tabs)' as never);
      openSheet(<AlumniSheet start={tab === 'messages' || tab === 'events' ? tab : 'updates'} />);
    } else if (go === 'partners') {
      // A program manager: an alum asked to hear from the team.
      router.push('/partners' as never);
    } else if (typeof go === 'string' && TABS.includes(go) && go !== 'today') router.navigate(`/(tabs)/${go}` as never);
  }, [lastResponse, state, where, router, openSheet]);

  if (ready && loadError) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.paper, padding: 24 }}>
        <View style={{ maxWidth: 420, width: '100%' }}>
          <H2>We couldn't reach your account</H2>
          <Small>Your progress is saved on our server, and we didn't want to start you over by mistake. Check your connection and try again.</Small>
          <Btn kind="pri" label="Try again" onPress={retryLoad} testID="retry-load" />
          <Btn kind="ghost" label="Sign out" onPress={signOut} />
          <Small style={{ marginTop: 14 }}>In crisis? Call or text 988, any time. In danger right now: 911.</Small>
        </View>
      </View>
    );
  }
  // The router is always mounted, so a deep link (like /admin or /plan) is known from the first render;
  // until the account is loaded, a cover sits on top.
  return (
    <>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.paper } }} />
      {ready ? <Overlays /> : (
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: C.field }}>
          <StatusBar style="light" />
          <ActivityIndicator color={C.coral} />
        </View>
      )}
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
        <OrgProvider>
          <PlusProvider>
            <ErrorBoundary>
              <Gate />
              <CoachSync />
              <WatchSync />
            </ErrorBoundary>
          </PlusProvider>
        </OrgProvider>
      </AppProvider>
    </SafeAreaProvider>
  );
}
