import * as SMS from 'expo-sms';
import { Linking, Platform } from 'react-native';

const digits = (n: string) => n.replace(/[^\d+]/g, '');

/**
 * Open the phone's messages app with one group text to these numbers, ready to send. Nothing is sent until the
 * person presses send. Returns false if no messages app could be opened, and 'cancelled' when the person closed
 * the message without sending it (iPhones report this; elsewhere it opens and we can't tell).
 */
export async function groupText(numbers: string[], body: string): Promise<boolean | 'cancelled'> {
  const to = numbers.map(digits).filter(Boolean);
  if (!to.length) return false;
  if (Platform.OS !== 'web') {
    try {
      if (await SMS.isAvailableAsync()) {
        const r = await SMS.sendSMSAsync(to, body);
        return r?.result === 'cancelled' ? 'cancelled' : true;
      }
    } catch {
      // fall through to a link
    }
  }
  // Web, or no SMS module: an sms: link. iPhones take a list of addresses in this form; Android takes commas.
  const ios = Platform.OS === 'ios' || (Platform.OS === 'web' && typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent));
  const url = ios
    ? `sms://open?addresses=${to.join(',')}&body=${encodeURIComponent(body)}`
    : `sms:${to.join(',')}?body=${encodeURIComponent(body)}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return false;
  }
}
