import { plusNow } from './plusState';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, parse, tmin, type DateStr } from '../domain/dates';
import { inQuiet, notifsFor } from '../domain/reminders';
import type { AppState } from '../domain/types';
import { savePushToken } from './remote';

const native = Platform.OS === 'ios' || Platform.OS === 'android';

if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

export async function notificationsAllowed(): Promise<boolean> {
  if (!native) return false;
  const p = await Notifications.getPermissionsAsync();
  return p.granted;
}

export async function askForNotifications(): Promise<boolean> {
  if (!native) return false;
  const cur = await Notifications.getPermissionsAsync();
  if (cur.granted) return true;
  if (!cur.canAskAgain) return false;
  const r = await Notifications.requestPermissionsAsync();
  return r.granted;
}

/** Register for push (used when something arrives from the person's people). Skipped quietly when not set up. */
export async function registerPush() {
  try {
    if (!native || !Device.isDevice || !(await notificationsAllowed())) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    if (!projectId) return;
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    if (data) await savePushToken(data);
  } catch {
    // Push is optional; local reminders still work.
  }
}

const at = (date: DateStr, minutes: number) => {
  const d = parse(date);
  d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return d;
};

/**
 * Schedule reminders on the phone. Plan reminders for today and the next two days, dose times for a week, and
 * one gentle "thinking of you" three days out (replaced every time the app opens, so it only arrives after
 * three days away). Everything is cancelled and rebuilt from the current state.
 */
let queue: Promise<void> = Promise.resolve();
let generation = 0;

export function scheduleReminders(s: AppState, today: DateStr): Promise<void> {
  // One rebuild at a time; a newer request makes an older one stop scheduling.
  const gen = ++generation;
  queue = queue.then(() => rebuild(s, today, gen)).catch(() => {});
  return queue;
}

async function rebuild(s: AppState, today: DateStr, gen: number) {
  if (!native || !(await notificationsAllowed())) return;
  await Notifications.cancelAllScheduledNotificationsAsync();
  if (!s.notif.on) return;
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('reminders', { name: 'Reminders', importance: Notifications.AndroidImportance.DEFAULT });
  }
  const now = Date.now();
  const jobs: { date: Date; body: string; go: string }[] = [];
  for (let i = 0; i < 7; i++) {
    const day = addDays(today, i);
    notifsFor(s, day, { plus: plusNow.active }).forEach((n) => {
      // Doses, and refill heads-ups (5 days out), are scheduled for the whole week so they arrive even if the app
      // isn't opened in between.
      if (i > 2 && n.kind !== 'meds' && n.kind !== 'refill') return;
      jobs.push({ date: at(day, n.v), body: n.body, go: n.go });
    });
  }
  const m = tmin(s.notif.morning);
  if (s.notif.k.quiet && m !== null && !inQuiet(m, s.notif)) {
    const name = s.profile.name.trim() || 'friend';
    jobs.push({ date: at(addDays(today, 3), m + 1), body: `Thinking of you, ${name}. No catching up needed. Today counts.`, go: 'today' });
  }
  // iOS keeps at most 64 pending reminders per app: keep the 60 soonest (dose times can add many in a week), so the
  // ones that go are the furthest out, not the "thinking of you" or the next few days.
  const soonest = jobs.filter((x) => x.date.getTime() > now + 30_000).sort((x, y) => x.date.getTime() - y.date.getTime()).slice(0, 60);
  for (const j of soonest) {
    if (gen !== generation) return;
    await Notifications.scheduleNotificationAsync({
      content: { body: j.body, data: { go: j.go } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: j.date, channelId: 'reminders' },
    });
  }
}

/**
 * Cancel every reminder on this phone (sign-out, account deletion). It waits for a rebuild that is under way and
 * stops any that is queued, so nothing is scheduled again for an account that has left this phone.
 */
export function cancelReminders(): Promise<void> {
  ++generation;
  queue = queue.then(async () => { if (native) await Notifications.cancelAllScheduledNotificationsAsync(); }).catch(() => {});
  return queue;
}

export async function sendTestNotification() {
  if (!native) return false;
  if (!(await askForNotifications())) return false;
  await Notifications.scheduleNotificationAsync({
    content: { body: 'This is a test. Your reminders are working.', data: { go: 'today' } },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 2, channelId: 'reminders' },
  });
  return true;
}
