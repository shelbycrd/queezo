// Home dashboard helpers, ported from frontend/src/services/home.js and DashboardView.

/** Morning 05:00–11:59, afternoon 12:00–17:59, evening otherwise, by the device clock. */
export function greeting(now = new Date()) {
  const hour = now.getHours();
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export interface Activity { study_streak: number; active_today: boolean; active_days: string[]; today: string; timezone: string }
export interface DashboardStats { deck_count: number; card_count: number }

const NARROW = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

/** The last seven server days (Asia/Manila), oldest first, as the website's streak strip shows them. */
export function studyWeek(activity: Activity) {
  const today = new Date(activity.today + 'T00:00:00Z');
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setUTCDate(date.getUTCDate() - 6 + index);
    const key = date.toISOString().slice(0, 10);
    return { key, label: NARROW[date.getUTCDay()], studied: activity.active_days.includes(key) };
  });
}

export const streakMessage = (activity: Activity) => activity.active_today
  ? 'You made time to learn today. Keep it going!'
  : 'A flashcard review or finished pomodoro keeps your streak going.';
