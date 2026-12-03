import AsyncStorage from '@react-native-async-storage/async-storage';

/**
 * Per-account, per-device preferences. The website keeps "Study sounds" in localStorage and the room-chat
 * accept/mute choices per username; the app adds haptics and notification switches. Nothing here is sent to
 * the server, so another account on the same phone starts from the defaults.
 */
export interface Preferences {
  sounds: boolean;
  haptics: boolean;
  chatSounds: boolean;
  pomodoroNotifications: boolean;
  deadlineNotifications: boolean;
  inviteNotifications: boolean;
}

export const DEFAULT_PREFERENCES: Readonly<Preferences> = Object.freeze({
  sounds: true, haptics: true, chatSounds: true,
  pomodoroNotifications: true, deadlineNotifications: true, inviteNotifications: true,
});

export const preferencesKey = (userId: number) => `queezo.preferences.v1.user.${userId}`;

export function parsePreferences(raw: string | null): Preferences {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object') return { ...DEFAULT_PREFERENCES };
    const result = { ...DEFAULT_PREFERENCES };
    for (const key of Object.keys(DEFAULT_PREFERENCES) as (keyof Preferences)[]) {
      if (typeof value[key] === 'boolean') result[key] = value[key];
    }
    return result;
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export async function loadPreferences(userId: number) {
  try { return parsePreferences(await AsyncStorage.getItem(preferencesKey(userId))); } catch { return { ...DEFAULT_PREFERENCES }; }
}

export async function savePreferences(userId: number, preferences: Preferences) {
  try { await AsyncStorage.setItem(preferencesKey(userId), JSON.stringify(preferences)); } catch { /* Defaults apply next launch. */ }
}
