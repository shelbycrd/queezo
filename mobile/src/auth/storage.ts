import * as SecureStore from 'expo-secure-store';

/** The only place the session token is persisted. It never goes to AsyncStorage, logs or the query cache. */
export interface StoredSession {
  token: string;
  expiresAt: string;
}

export interface SessionStorage {
  load(): Promise<StoredSession | null>;
  save(session: StoredSession): Promise<void>;
  clear(): Promise<void>;
}

const KEY = 'queezo_session_v1';

export const secureSessionStorage: SessionStorage = {
  async load() {
    let raw: string | null;
    try {
      raw = await SecureStore.getItemAsync(KEY);
    } catch {
      return null; // Unreadable keystore entry: treat as signed out rather than crash.
    }
    if (!raw) return null;
    try {
      const value = JSON.parse(raw);
      if (typeof value?.token === 'string' && value.token && typeof value?.expiresAt === 'string') {
        return { token: value.token, expiresAt: value.expiresAt };
      }
    } catch {
      // fall through
    }
    await secureSessionStorage.clear();
    return null;
  },
  async save(session) {
    await SecureStore.setItemAsync(KEY, JSON.stringify(session), {
      keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    });
  },
  async clear() {
    try {
      await SecureStore.deleteItemAsync(KEY);
    } catch {
      // Nothing more can be done; the in-memory session is already gone.
    }
  },
};
