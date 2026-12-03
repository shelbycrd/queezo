import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** Device-local time, refreshed on every interval boundary and when the app returns to the foreground. */
export function useNow(intervalMs = 60_000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const wait = intervalMs - (Date.now() % intervalMs) + 50;
      timer = setTimeout(() => { setNow(new Date()); schedule(); }, wait);
    };
    schedule();
    const subscription = AppState.addEventListener('change', (status) => { if (status === 'active') setNow(new Date()); });
    return () => { clearTimeout(timer); subscription.remove(); };
  }, [intervalMs]);
  return now;
}
