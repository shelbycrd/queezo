const mockStore = new Map<string, string>();
jest.mock('expo-secure-store', () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 'afterFirstUnlockThisDeviceOnly',
  getItemAsync: jest.fn(async (key: string) => mockStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => { mockStore.set(key, value); }),
  deleteItemAsync: jest.fn(async (key: string) => { mockStore.delete(key); }),
}));

import * as SecureStore from 'expo-secure-store';
import { secureSessionStorage } from '../storage';
import { parseApiUrl } from '../../config';

beforeEach(() => mockStore.clear());

describe('secure session storage', () => {
  it('persists the session only in SecureStore, restricted to this device', async () => {
    await secureSessionStorage.save({ token: 'abc', expiresAt: '2099-01-01T00:00:00Z' });
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('queezo_session_v1', expect.any(String), {
      keychainAccessible: 'afterFirstUnlockThisDeviceOnly',
    });
    await expect(secureSessionStorage.load()).resolves.toEqual({ token: 'abc', expiresAt: '2099-01-01T00:00:00Z' });
  });

  it('clears the entry', async () => {
    await secureSessionStorage.save({ token: 'abc', expiresAt: 'x' });
    await secureSessionStorage.clear();
    await expect(secureSessionStorage.load()).resolves.toBeNull();
  });

  it('treats a corrupt entry as signed out and removes it', async () => {
    mockStore.set('queezo_session_v1', '{not json');
    await expect(secureSessionStorage.load()).resolves.toBeNull();
    expect(mockStore.has('queezo_session_v1')).toBe(false);
  });

  it('treats an unreadable keystore as signed out', async () => {
    (SecureStore.getItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keystore locked'));
    await expect(secureSessionStorage.load()).resolves.toBeNull();
  });
});

describe('API base URL', () => {
  it('normalises trailing slashes and rejects unsafe values', () => {
    expect(parseApiUrl('https://queezo-dev.example.com/')).toBe('https://queezo-dev.example.com');
    expect(() => parseApiUrl('')).toThrow(/not set/);
    expect(() => parseApiUrl('not a url')).toThrow(/valid URL/);
    expect(() => parseApiUrl('ftp://x.example.com')).toThrow(/http/);
    expect(() => parseApiUrl('https://user:pw@x.example.com')).toThrow(/credentials/);
    expect(() => parseApiUrl('https://x.example.com/?a=1')).toThrow(/query/);
    expect(() => parseApiUrl('https://x.example.com/api')).toThrow(/origin/);
  });
});
