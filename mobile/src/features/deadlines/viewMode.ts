import AsyncStorage from '@react-native-async-storage/async-storage';

/** List or Calendar, remembered per account on this device, as the website remembers it per browser. */
const key = (userId: number) => `queezo.deadlines.view.${userId}`;

export async function savedView(userId: number): Promise<'list' | 'calendar'> {
  try { return (await AsyncStorage.getItem(key(userId))) === 'calendar' ? 'calendar' : 'list'; } catch { return 'list'; }
}

export async function rememberView(userId: number, mode: 'list' | 'calendar') {
  try { await AsyncStorage.setItem(key(userId), mode); } catch { /* Storage can be unavailable. */ }
}
