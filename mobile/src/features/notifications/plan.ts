// Pure scheduling rules for local notifications. Native calls live in ./native.ts.
import type { Deadline, ReminderPreferences } from '../deadlines/logic';
import { offsetLabel } from '../deadlines/logic';
import { PHASE_NAMES, advanceTimer, type TimerState } from '../pomodoro/core';

export interface Planned {
  identifier: string;
  date: number; // epoch ms
  title: string;
  body: string;
  channelId: 'pomodoro' | 'deadlines';
  url: string;
}

/** iOS keeps at most 64 pending local notifications per app; leave room for Pomodoro and headroom. */
export const MAX_DEADLINE_NOTIFICATIONS = 48;

export const pomodoroId = (userId: number) => `pomodoro:${userId}`;
export const deadlinePrefix = (userId: number) => `deadline:${userId}:`;
export const deadlineId = (userId: number, id: number, offset: number) => `${deadlinePrefix(userId)}${id}:${offset}`;

/**
 * The single Pomodoro notification for a running timer, with the same title and message the in-app alert
 * will show (computed by advancing a copy of the state). Null when the timer is not running.
 */
export function planPomodoro(state: TimerState, userId: number, now = Date.now()): Planned | null {
  if (!state.running || state.deadline === null || state.deadline <= now) return null;
  const copy: TimerState = JSON.parse(JSON.stringify(state));
  const notice = advanceTimer(copy, state.deadline);
  return {
    identifier: pomodoroId(userId), date: state.deadline, channelId: 'pomodoro', url: 'queezo://pomodoro',
    title: notice?.title ?? `${PHASE_NAMES[state.phase]} finished`,
    body: notice?.message ?? 'Open Queezo to start the next phase.',
  };
}

/**
 * Device reminders mirroring the server's reminder settings: custom offsets per deadline, otherwise the
 * account defaults when enabled; none when disabled or completed. Only future times are scheduled, the
 * soonest first, capped for the platform limit. The server's in-app reminders (Home, website bell) stay
 * the source of truth for what was delivered and dismissed.
 */
export function planDeadlines(items: Deadline[], preferences: ReminderPreferences | null, userId: number, now = Date.now()): Planned[] {
  const planned: Planned[] = [];
  for (const item of items) {
    if (item.status === 'completed') continue;
    const offsets = item.reminder_mode === 'custom' ? item.reminder_offsets
      : item.reminder_mode === 'default' && preferences?.enabled ? preferences.offsets : [];
    const due = Date.parse(item.due_at);
    for (const offset of new Set(offsets)) {
      const date = due - offset * 60_000;
      if (!Number.isFinite(date) || date <= now) continue;
      planned.push({
        identifier: deadlineId(userId, item.id, offset), date, channelId: 'deadlines',
        url: `queezo://deadline-editor?id=${item.id}`,
        title: offset === 0 ? `Due now: ${item.title}` : `Reminder: ${item.title}`,
        body: offset === 0 ? 'This deadline is due now.' : `Due ${offsetLabel(offset).replace(/ before$/, '')} from now.`,
      });
    }
  }
  return planned.sort((a, b) => a.date - b.date || a.identifier.localeCompare(b.identifier)).slice(0, MAX_DEADLINE_NOTIFICATIONS);
}

/**
 * What to cancel and what to (re)schedule so the device matches `wanted`. Entries whose identifier belongs
 * to this account's deadline space but are not wanted, or whose time changed, are cancelled. Anything for
 * another account (a previous sign-in on this device) is always cancelled.
 */
export function reconcile(existing: { identifier: string; date: number | null }[], wanted: Planned[], userId: number) {
  const mine = deadlinePrefix(userId);
  const want = new Map(wanted.map((item) => [item.identifier, item]));
  const cancel: string[] = [];
  const keep = new Set<string>();
  for (const entry of existing) {
    const { identifier } = entry;
    const foreign = (identifier.startsWith('deadline:') && !identifier.startsWith(mine)) ||
      (identifier.startsWith('pomodoro:') && identifier !== pomodoroId(userId));
    if (foreign) { cancel.push(identifier); continue; }
    if (!identifier.startsWith(mine)) continue;
    const target = want.get(identifier);
    if (target && entry.date === target.date) keep.add(identifier);
    else cancel.push(identifier);
  }
  return { cancel, schedule: wanted.filter((item) => !keep.has(item.identifier)) };
}

/** Remote invitations open the signed-in inbox, even for legacy pushes containing a room URL. */
export function notificationPath(data: unknown, identifier: string, userId: number): string | null {
  if (!data || typeof data !== 'object') return null;
  const { type, url } = data as Record<string, unknown>;
  if (type === 'room_invite') return '/study-rooms';
  if (identifier === pomodoroId(userId) && url === 'queezo://pomodoro') return '/pomodoro';
  if (typeof url !== 'string') return null;
  const match = /^queezo:\/\/deadline-editor\?id=(\d{1,12})$/.exec(url);
  if (!match || !identifier.startsWith(`${deadlinePrefix(userId)}${match[1]}:`)) return null;
  return `/deadline-editor?id=${match[1]}`;
}
