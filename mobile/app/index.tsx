import { Redirect } from 'expo-router';
import { View } from 'react-native';
import { useApp } from '../src/lib/store';
import { C } from '../src/lib/theme';

// The bare / route: send people to Today once their state is loaded. The gate in _layout handles sign-in and onboarding.
export default function Index() {
  const { state, session } = useApp();
  if (session && state) return <Redirect href="/(tabs)" />;
  return <View style={{ flex: 1, backgroundColor: C.paper }} />;
}
