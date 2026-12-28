import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Vibration } from 'react-native';
import { useApi, useInvalidate } from '../../api/hooks';
import { useToast } from '../../components';
import * as native from '../notifications/native';
import { planPomodoro, pomodoroId } from '../notifications/plan';
import { haptic, playSound } from '../settings/feedback';
import { useDevice } from '../settings/DeviceProvider';
import { advanceTimer, clockText, createState, pauseTimer, remainingMs, restoreState, type Notice, type TimerState } from './core';

/**
 * Per-device timer, like the website's account-scoped localStorage. The server only learns that a study
 * interval finished (POST /api/activity/pomodoro, which marks the study day); it never stores the timer.
 */
export const storageKey = (userId: number) => `queezo.pomodoro.v1.user.${userId}`;

type Action = (state: TimerState) => void;
interface PomodoroApi {
  ready: boolean;
  state: TimerState;
  remaining: number;
  text: string;
  storageAvailable: boolean;
  alert: Notice | null;
  dismissAlert: () => void;
  act: (action?: Action, options?: { skipOnCompletion?: boolean }) => Promise<void>;
}

const PomodoroContext = createContext<PomodoroApi | null>(null);

export function PomodoroProvider({ children }: { children: ReactNode }) {
  const { api, userId } = useApi();
  const invalidate = useInvalidate();
  const toast = useToast();
  const device = useDevice();
  const allowNotify = device.preferences.pomodoroNotifications && device.permission === 'granted';
  const allowRef = useRef(allowNotify);
  allowRef.current = allowNotify;
  const state = useRef<TimerState>(createState());
  const queue = useRef<Promise<void>>(Promise.resolve());
  const alive = useRef(true);
  const [ready, setReady] = useState(false);
  const [revision, setRevision] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [storageAvailable, setStorageAvailable] = useState(true);
  const [alert, setAlert] = useState<Notice | null>(null);
  const key = storageKey(userId);

  /** Keep exactly one scheduled notification, matching the running interval (or none). */
  const reschedule = useCallback(async () => {
    if (!alive.current) return;
    const planned = allowRef.current ? planPomodoro(state.current, userId) : null;
    await native.syncTimer(pomodoroId(userId), planned).catch(() => {});
  }, [userId]);

  const save = useCallback(async () => {
    try {
      await AsyncStorage.setItem(key, JSON.stringify(state.current));
      setStorageAvailable(true);
    } catch {
      setStorageAvailable(false);
    }
    await reschedule();
  }, [key, reschedule]);

  const act = useCallback((action: Action = () => {}, { skipOnCompletion = false } = {}) => {
    const operation = async () => {
      if (!alive.current) return;
      const previousPomodoros = state.current.totalPomodoros;
      const event = advanceTimer(state.current);
      let failure: unknown;
      try { if (!event || !skipOnCompletion) action(state.current); } catch (error) { failure = error; }
      // Commit a completed interval even if the following user action is invalid.
      await save();
      if (!alive.current) return;
      setRevision((value) => value + 1);
      setNow(Date.now());
      if (event && state.current.totalPomodoros > previousPomodoros) {
        // A completed study interval marks this account's day, never a break. Repeats are idempotent.
        api.post('/api/activity/pomodoro').then(() => invalidate('dashboard')).catch(() => {});
      }
      if (event) {
        setAlert(event);
        playSound('complete');
        haptic('success');
        if (device.preferences.haptics) Vibration.vibrate(400);
        toast.show(`${event.title}. ${event.message}`, 'info');
      }
      if (failure) throw failure;
    };
    const result = queue.current.then(operation);
    queue.current = result.catch(() => {});
    return result;
  }, [api, invalidate, save, toast, device.preferences.haptics]);

  // Load this account's timer once; sign-out unmounts the provider, which pauses and saves it.
  useEffect(() => {
    alive.current = true;
    let cancelled = false;
    AsyncStorage.getItem(key)
      .then((raw) => { if (!cancelled) state.current = restoreState(raw ? JSON.parse(raw) : null); })
      .catch(() => { if (!cancelled) setStorageAvailable(false); })
      .finally(() => { if (!cancelled) { setReady(true); setRevision((value) => value + 1); } });
    return () => {
      cancelled = true;
      alive.current = false;
      if (state.current.running) pauseTimer(state.current);
      void AsyncStorage.setItem(key, JSON.stringify(state.current)).catch(() => {});
    };
  }, [key]);

  useEffect(() => { if (ready) void reschedule(); }, [allowNotify, ready, reschedule]);

  // Deadline-based: background time is counted, and a finished interval is credited on return.
  useEffect(() => {
    if (!ready) return undefined;
    const tick = () => {
      if (AppState.currentState !== 'active') return;
      if (state.current.running && (state.current.deadline ?? Infinity) <= Date.now()) void act();
      else if (state.current.running) setNow(Date.now());
    };
    const interval = setInterval(tick, 250);
    const subscription = AppState.addEventListener('change', (status) => { if (status === 'active') tick(); });
    tick();
    return () => { clearInterval(interval); subscription.remove(); };
  }, [act, ready]);

  // The ticker runs every 250 ms, but consumers re-render only when the displayed second changes.
  const remaining = Math.min(state.current.intervalMs, Math.ceil(remainingMs(state.current, now) / 1000) * 1000);
  const value = useMemo<PomodoroApi>(() => ({
    ready, state: state.current, remaining, text: clockText(remaining), storageAvailable, alert,
    dismissAlert: () => setAlert(null), act,
  // revision is the signal that the mutable state object changed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [ready, revision, remaining, storageAvailable, alert, act]);

  return <PomodoroContext.Provider value={value}>{children}</PomodoroContext.Provider>;
}

export function usePomodoro(): PomodoroApi {
  const value = useContext(PomodoroContext);
  if (!value) throw new Error('usePomodoro must be used inside <PomodoroProvider>.');
  return value;
}
