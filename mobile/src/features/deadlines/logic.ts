// Port of frontend/src/services/deadlines.js. Keep the two in step.

export type DeadlineType = 'assignment' | 'quiz' | 'examination' | 'project' | 'presentation' | 'other';
export type Priority = 'low' | 'medium' | 'high';
export type DeadlineStatus = 'pending' | 'in_progress' | 'completed';
export type ReminderMode = 'default' | 'custom' | 'disabled';
export type Urgency = 'overdue' | 'today' | 'soon' | 'upcoming';

export interface Deadline {
  id: number; subject_id: number | null; subject: { id: number; name: string; color: string } | null;
  title: string; type: DeadlineType; description: string | null; due_date: string; due_time: string; due_at: string;
  timezone: string; priority: Priority; status: DeadlineStatus; completed_at: string | null; completed_late: boolean;
  created_at: string; updated_at: string; reminder_mode: ReminderMode; reminder_offsets: number[];
}
export interface DeadlinePage { items: Deadline[]; has_more: boolean }
export interface CalendarDay { date: string; count: number; id: number; title: string; color: string | null }
export interface DeadlineSummary { overdue: number; due_soon: number; in_progress: number }
export interface ReminderPreferences { enabled: boolean; offsets: number[]; timezone: string | null }
export interface ReminderNotification {
  id: number; deadline_id: number; title: string; due_at: string; delivered_at: string; offset_minutes: number;
}

export const TYPES: Record<DeadlineType, string> = {
  assignment: 'Assignment', quiz: 'Quiz', examination: 'Examination', project: 'Project', presentation: 'Presentation', other: 'Other',
};
export const PRIORITIES: Record<Priority, string> = { low: 'Low', medium: 'Medium', high: 'High' };
export const STATUSES: Record<DeadlineStatus, string> = { pending: 'Pending', in_progress: 'In Progress', completed: 'Completed' };
export const URGENCY_LABELS: Record<Urgency, string> = { overdue: 'Overdue', today: 'Due Today', soon: 'Due Soon', upcoming: 'Upcoming' };
export const REMINDER_PRESETS: [number, string][] = [[1440, '1 day before'], [180, '3 hours before'], [0, 'At deadline']];
export const MAX_OFFSET = 10080;
export const TITLE_LIMIT = 120;
export const DESCRIPTION_LIMIT = 2000;
const HOUR = 60 * 60 * 1000;
const pad = (value: number) => String(value).padStart(2, '0');

export function deviceZone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
}
export const localDateKey = (date: Date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
const dateAtUtc = (key: string) => new Date(key + 'T00:00:00Z');
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT_MONTHS = MONTHS.map((month) => month.slice(0, 3));
/** Device-locale formatters (as the website's Intl use); null when the runtime lacks Intl date support. */
function formatter(options: Intl.DateTimeFormatOptions) {
  try { return new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }); } catch { return null; }
}
const dateFormatter = formatter({ dateStyle: 'medium' });
const monthFormatter = formatter({ month: 'long', year: 'numeric' });

/** A calendar date in the device's locale ("Dec 2, 2026" in en-US), never shifted by time zone. */
export function dateLabel(key: string) {
  const date = dateAtUtc(key);
  try { if (dateFormatter) return dateFormatter.format(date); } catch { /* Fall back below. */ }
  return `${SHORT_MONTHS[date.getUTCMonth()]} ${date.getUTCDate()}, ${date.getUTCFullYear()}`;
}
export function monthLabel(key: string) {
  const date = dateAtUtc(key + '-01');
  try { if (monthFormatter) return monthFormatter.format(date); } catch { /* Fall back below. */ }
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
/** Date in the device locale; the time follows the account's 12H/24H preference, as on the website. */
export function dateTimeLabel(value: string, format: '12h' | '24h' = '12h') {
  const date = new Date(value);
  const minutes = date.getHours() * 60 + date.getMinutes();
  const hour = Math.floor(minutes / 60);
  const time = format === '24h' ? `${pad(hour)}:${pad(minutes % 60)}` : `${hour % 12 || 12}:${pad(minutes % 60)} ${hour < 12 ? 'AM' : 'PM'}`;
  return `${dateLabel(localDateKey(date))}, ${time}`;
}

export function urgency(item: Pick<Deadline, 'status' | 'due_at'>, now = new Date()): Urgency | null {
  if (item.status === 'completed') return null;
  const due = new Date(item.due_at);
  if (due < now) return 'overdue';
  if (localDateKey(due) === localDateKey(now)) return 'today';
  return due.getTime() - now.getTime() <= 72 * HOUR ? 'soon' : 'upcoming';
}

/** Compare calendar days separately from exact instants, including days around DST changes. */
export function groupDeadlines(items: Deadline[], now = new Date()) {
  const dayLength = 24 * HOUR;
  const today = dateAtUtc(localDateKey(now));
  const daysLeft = (7 - today.getUTCDay()) % 7;
  const groups = ['Overdue', 'Today', 'Tomorrow', 'This Week', 'Later'].map((label) => ({ label, items: [] as Deadline[] }));
  for (const item of [...items].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at) || a.id - b.id)) {
    if (item.status === 'completed') continue;
    const due = new Date(item.due_at);
    const days = (dateAtUtc(localDateKey(due)).getTime() - today.getTime()) / dayLength;
    const index = due < now ? 0 : days === 0 ? 1 : days === 1 ? 2 : days <= daysLeft ? 3 : 4;
    groups[index].items.push(item);
  }
  return groups.filter((group) => group.items.length);
}

export function monthDays(month: string) {
  const first = dateAtUtc(month + '-01');
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  const cells = Array.from({ length: Math.ceil((leading + days) / 7) * 7 }, (_, index) => {
    const day = index - leading + 1;
    return day > 0 && day <= days ? `${month}-${pad(day)}` : null;
  });
  return {
    from: month + '-01', to: `${month}-${pad(days)}`,
    weeks: Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7)),
  };
}

export function shiftMonth(month: string, direction: number) {
  const date = dateAtUtc(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + direction);
  const next = date.toISOString().slice(0, 7);
  return next >= '1900-01' && next <= '9998-12' ? next : month;
}

export type DeadlineFilters = Partial<Record<'subject_id' | 'type' | 'status' | 'priority' | 'due_from' | 'due_to' | 'sort' | 'limit' | 'offset' | 'calendar', string | number | boolean | null>>;

export function deadlineQuery(fields: DeadlineFilters) {
  const query = Object.entries(fields)
    .filter(([, value]) => value !== '' && value != null)
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
    .join('&');
  return '/api/deadlines' + (query ? `?${query}` : '');
}

/** "1440, 180" → [1440, 180]. Returns null when the text is not 0–5 offsets of 0–10080 minutes. */
export function parseOffsets(text: string): number[] | null {
  if (!text.trim()) return [];
  const parts = text.split(',').map((part) => part.trim());
  if (parts.length > 5 || parts.some((part) => !/^\d+$/.test(part) || Number(part) > MAX_OFFSET)) return null;
  return [...new Set(parts.map(Number))].sort((a, b) => b - a);
}

export function offsetLabel(minutes: number) {
  const preset = REMINDER_PRESETS.find(([value]) => value === minutes);
  if (preset) return preset[1];
  if (minutes % 1440 === 0) return `${minutes / 1440} day${minutes === 1440 ? '' : 's'} before`;
  if (minutes % 60 === 0) return `${minutes / 60} hour${minutes === 60 ? '' : 's'} before`;
  return `${minutes} minute${minutes === 1 ? '' : 's'} before`;
}

export function isDateKey(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = dateAtUtc(value);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value && value >= '1900-01-01' && value <= '9998-12-31';
}
