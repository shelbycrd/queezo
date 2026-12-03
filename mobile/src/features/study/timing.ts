import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Timing } from '../flashcards/logic';

/**
 * Classic time limits are a per-device preference, as on the website (sessionStorage): the server
 * session has no clock. `deadline` and `presentation` track the running countdown across restarts.
 */
export type ClassicTiming =
  | { mode: 'unlimited' }
  | { mode: 'timed'; scope: 'question' | 'deck'; seconds: number; deadline?: number; presentation?: number; expiredPresentation?: number };

const memory = new Map<string, ClassicTiming>();
const key = (userId: number, sessionId: string) => `queezo.study-timing.${userId}.${sessionId}`;

export async function saveTiming(userId: number, sessionId: string, timing: Timing | ClassicTiming) {
  memory.set(key(userId, sessionId), timing as ClassicTiming);
  try { await AsyncStorage.setItem(key(userId, sessionId), JSON.stringify(timing)); } catch { /* In-memory timing still works. */ }
}

export function isValidTiming(value: any): value is ClassicTiming {
  return value?.mode === 'timed' && ['question', 'deck'].includes(value.scope) && Number.isFinite(value.seconds) &&
    value.seconds >= 1 && value.seconds <= 10800 && (!value.deadline || Number.isFinite(value.deadline));
}

export async function loadTiming(userId: number, sessionId: string): Promise<ClassicTiming> {
  const cached = memory.get(key(userId, sessionId));
  if (cached) return cached;
  try {
    const value = JSON.parse((await AsyncStorage.getItem(key(userId, sessionId))) ?? 'null');
    if (isValidTiming(value)) return value;
  } catch { /* Older or unreadable sessions are unlimited. */ }
  return { mode: 'unlimited' };
}
