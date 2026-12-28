import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Platform } from 'react-native';
import { useApi } from '../../api/hooks';
import { useDeadlineList, useReminderPreferences } from '../deadlines/api';
import * as native from '../notifications/native';
import { notificationPath, planDeadlines } from '../notifications/plan';
import { configureFeedback, release } from './feedback';
import { DEFAULT_PREFERENCES, loadPreferences, savePreferences, type Preferences } from './preferences';

interface DeviceApi {
  preferences: Preferences;
  setPreference: <K extends keyof Preferences>(key: K, value: Preferences[K]) => Promise<void>;
  permission: native.PermissionState;
  /** Ask for notification permission (only prompts when the OS still allows asking). */
  askPermission: () => Promise<native.PermissionState>;
  pushStatus: string;
  ready: boolean;
}

const DeviceContext = createContext<DeviceApi | null>(null);

/**
 * Per-account device services for the signed-in area: preferences, sound/haptic settings, local deadline
 * reminders, the push token for room invitations, and routing of notification taps. Unmounting (sign-out
 * or account switch) cancels this account's scheduled notifications and releases audio players.
 */
export function DeviceProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const { api, userId } = useApi();
  const [preferences, setPreferences] = useState<Preferences>({ ...DEFAULT_PREFERENCES });
  const [ready, setReady] = useState(false);
  const [permission, setPermission] = useState<native.PermissionState>('undetermined');
  const [pushStatus, setPushStatus] = useState('Not registered yet.');
  const pushRevision = useRef(0);
  const handled = useRef(new Set<string>());

  // Every active deadline (paged by 100) plus the account's default reminder offsets.
  const deadlines = useDeadlineList({ status: 'active', limit: 100, offset: 0, sort: 'due' }, ready);
  const reminderDefaults = useReminderPreferences();

  useEffect(() => {
    let cancelled = false;
    native.installHandler();
    void native.ensureChannels().catch(() => {});
    void loadPreferences(userId).then((loaded) => {
      if (cancelled) return;
      setPreferences(loaded);
      configureFeedback(loaded);
      setReady(true);
    });
    void native.permission().then((state) => { if (!cancelled) setPermission(state); });
    return () => {
      cancelled = true;
      pushRevision.current++;
      void native.clearAll().catch(() => {});
      release();
    };
  }, [userId]);

  const setPreference = useCallback(async <K extends keyof Preferences>(key: K, value: Preferences[K]) => {
    const next = { ...preferences, [key]: value };
    setPreferences(next);
    configureFeedback(next);
    await savePreferences(userId, next);
  }, [preferences, userId]);

  const askPermission = useCallback(async () => {
    const state = await native.requestPermission();
    setPermission(state);
    return state;
  }, []);

  // Deadline reminders: reconcile on data change, preference change and return to the foreground.
  const syncDeadlines = useCallback(async () => {
    if (!ready) return;
    const allowed = preferences.deadlineNotifications && permission === 'granted';
    const wanted = allowed && deadlines.data && reminderDefaults.data
      ? planDeadlines(deadlines.data.items, reminderDefaults.data, userId) : [];
    if (allowed && (!deadlines.data || !reminderDefaults.data)) return; // Keep what is scheduled until data loads.
    try { await native.syncDeadlines(wanted, userId); } catch { /* Retried on the next change. */ }
  }, [ready, preferences.deadlineNotifications, permission, deadlines.data, reminderDefaults.data, userId]);
  useEffect(() => { void syncDeadlines(); }, [syncDeadlines]);

  // Push token for room invitations: register when allowed, unregister when switched off.
  const syncPush = useCallback(async () => {
    if (!ready) return;
    const revision = ++pushRevision.current;
    if (!preferences.inviteNotifications || permission !== 'granted') {
      setPushStatus(preferences.inviteNotifications ? 'Allow notifications to receive invitations while Queezo is closed.' : 'Off for this device.');
      try {
        await api.delete('/api/push/token');
      } catch {
        if (revision === pushRevision.current) setPushStatus('Could not unregister. Alerts may continue until Queezo reconnects.');
      }
      return;
    }
    const result = await native.pushToken();
    if (revision !== pushRevision.current) return;
    if ('unavailable' in result) { setPushStatus(result.unavailable); return; }
    try {
      await api.put('/api/push/token', { token: result.token, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
      if (revision === pushRevision.current) setPushStatus('On: invitations arrive even when Queezo is closed.');
    } catch {
      if (revision === pushRevision.current) setPushStatus('Registration failed. It will be retried when Queezo opens again.');
    }
  }, [ready, preferences.inviteNotifications, permission, api]);
  useEffect(() => { void syncPush(); }, [syncPush]);

  useEffect(() => {
    let active = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      void native.permission().then((current) => {
        if (!active) return;
        if (current === permission) void syncPush();
        else setPermission(current); // The effect registers using the new permission.
      });
      void deadlines.refetch();
    });
    return () => { active = false; subscription.remove(); };
  }, [deadlines, permission, syncPush]);

  // Notification taps, including the one that cold-started the app.
  useEffect(() => {
    let active = true;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!active || !response) return;
      const key = response.notification.request.identifier + ':' + response.notification.date;
      if (handled.current.has(key)) return;
      handled.current.add(key);
      const { identifier, content } = response.notification.request;
      const path = notificationPath(content.data, identifier, userId);
      Notifications.clearLastNotificationResponse();
      if (path) router.push(path as never);
    };
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => {});
    const subscription = Notifications.addNotificationResponseReceivedListener(open);
    return () => { active = false; subscription.remove(); };
  }, [router, userId]);

  const value = useMemo<DeviceApi>(() => ({ preferences, setPreference, permission, askPermission, pushStatus, ready }),
    [preferences, setPreference, permission, askPermission, pushStatus, ready]);
  return <DeviceContext.Provider value={value}>{children}</DeviceContext.Provider>;
}

export function useDevice(): DeviceApi {
  const value = useContext(DeviceContext);
  if (!value) throw new Error('useDevice must be used inside <DeviceProvider>.');
  return value;
}
