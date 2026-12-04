import { View } from 'react-native';
import { C } from '../src/lib/theme';

// The gate in _layout sends people to sign in, onboarding or Today.
export default function Index() {
  return <View style={{ flex: 1, backgroundColor: C.paper }} />;
}
