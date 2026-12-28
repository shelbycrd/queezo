import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { notificationQueue } from './queue';
import { reconcile, type Planned } from './plan';

/**
 * Thin wrapper over expo-notifications. Local notifications (Pomodoro, deadlines) work in development
 * builds and Expo Go. Remote push (room invitations) needs a development or release build, a physical
 * device and an EAS project ID (Expo Go on Android does not support remote push since SDK 53).
 */

let foregroundRoute = '';
/** The screen currently shown, so a foreground notification about it is not shown twice. */
export function setForegroundRoute(route: string) { foregroundRoute = route; }

export function installHandler() {
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const data = notification.request.content.data as Record<string, unknown> | undefined;
      // In the foreground the app already shows its own alert (Pomodoro) or invitation prompt.
      const inApp = notification.request.identifier.startsWith('pomodoro:') || data?.type === 'room_invite';
      const show = !inApp && !(foregroundRoute === '/deadlines' && notification.request.identifier.startsWith('deadline:'));
      return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
    },
  });
}

export async function ensureChannels() {
  if (Platform.OS !== 'android') return;
  await Promise.all([
    Notifications.setNotificationChannelAsync('pomodoro', { name: 'Pomodoro timer', importance: Notifications.AndroidImportance.HIGH, sound: 'default' }),
    Notifications.setNotificationChannelAsync('deadlines', { name: 'Deadline reminders', importance: Notifications.AndroidImportance.DEFAULT, sound: 'default' }),
    Notifications.setNotificationChannelAsync('room-invites', { name: 'Study room invitations', importance: Notifications.AndroidImportance.HIGH, sound: 'default' }),
  ]);
}

export type PermissionState = 'granted' | 'denied' | 'undetermined';

export async function permission(): Promise<PermissionState> {
  try {
    const result = await Notifications.getPermissionsAsync();
    return result.granted || result.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL ? 'granted' : result.canAskAgain ? 'undetermined' : 'denied';
  } catch { return 'denied'; }
}

/** Ask once, at a moment the user expects it (enabling a setting or starting a timer). */
export async function requestPermission(): Promise<PermissionState> {
  const current = await permission();
  if (current !== 'undetermined') return current;
  try {
    await ensureChannels(); // Android 13+ shows the prompt only after a channel exists.
    const result = await Notifications.requestPermissionsAsync();
    return result.granted ? 'granted' : 'denied';
  } catch { return 'denied'; }
}

const enqueue = notificationQueue();

async function schedule(item: Planned) {
  await Notifications.scheduleNotificationAsync({
    identifier: item.identifier,
    content: { title: item.title, body: item.body, data: { url: item.url, date: item.date }, sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: item.date, channelId: item.channelId },
  });
}

async function cancel(identifier: string) {
  try { await Notifications.cancelScheduledNotificationAsync(identifier); } catch { /* Already gone. */ }
}

async function scheduled() {
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return all.map((entry) => ({
    identifier: entry.identifier,
    date: typeof entry.content.data?.date === 'number' ? (entry.content.data.date as number) : null,
  }));
}

/** Make this device's deadline reminders match `wanted`, and clear anything left by another account. */
export function syncDeadlines(wanted: Planned[], userId: number) {
  return enqueue(async () => {
    const { cancel: stale, schedule: missing } = reconcile(await scheduled(), wanted, userId);
    await Promise.all(stale.map(cancel));
    for (const item of missing) await schedule(item);
  });
}

export function syncTimer(identifier: string, planned: Planned | null) {
  return enqueue(async () => {
    await cancel(identifier);
    if (planned && planned.date > Date.now()) await schedule(planned);
  });
}

export function clearAll() {
  return enqueue(async () => {
    await Promise.allSettled([
      Notifications.cancelAllScheduledNotificationsAsync(),
      Notifications.dismissAllNotificationsAsync(),
    ]);
  });
}

/** The Expo push token, or a reason it is unavailable. Never logged. */
export async function pushToken(): Promise<{ token: string } | { unavailable: string }> {
  if (!Device.isDevice) return { unavailable: 'Push notifications need a physical device.' };
  const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return { unavailable: 'Push is not configured for this build (no EAS project ID).' };
  if (Constants.executionEnvironment === 'storeClient' && Platform.OS === 'android') {
    return { unavailable: 'Expo Go on Android cannot receive push notifications. Use a development build.' };
  }
  try {
    const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
    return { token: data };
  } catch {
    return { unavailable: 'The push token could not be obtained. Check notification settings and connectivity.' };
  }
}
