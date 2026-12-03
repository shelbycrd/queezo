// Port of frontend/src/services/schedule.js. Times are minutes after midnight in memory and
// "HH:MM" (24-hour) on the wire, whatever the display format. Keep the two in step.

export type TimeFormat = '12h' | '24h';
export type Period = 'AM' | 'PM';
export type ScheduleColor = 'blue' | 'mint' | 'lilac' | 'peach' | 'rose' | 'butter' | 'sky' | 'sage';

export interface Meeting { id: number; weekday: number; start: string; end: string; location: string | null }
export interface Subject {
  id: number; name: string; code: string | null; instructor: string | null; location: string | null;
  color: ScheduleColor; meetings: Meeting[];
}
export interface ConflictSide { subject_id: number; subject: string; meeting_id: number; start: string; end: string }
export interface Conflict { weekday: number; a: ConflictSide; b: ConflictSide }
export interface ScheduleSnapshot { time_format: TimeFormat; subjects: Subject[]; conflicts: Conflict[] }
export interface SavedSchedule extends ScheduleSnapshot { subject_id: number; warnings: Conflict[] }

export const WEEKDAYS = [
  { key: 0, short: 'Mon', long: 'Monday' }, { key: 1, short: 'Tue', long: 'Tuesday' },
  { key: 2, short: 'Wed', long: 'Wednesday' }, { key: 3, short: 'Thu', long: 'Thursday' },
  { key: 4, short: 'Fri', long: 'Friday' }, { key: 5, short: 'Sat', long: 'Saturday' },
  { key: 6, short: 'Sun', long: 'Sunday' },
] as const;
export const SCHEDULE_DAYS = WEEKDAYS.slice(0, 6);
export const COLORS: { key: ScheduleColor; label: string }[] = [
  { key: 'blue', label: 'Blue' }, { key: 'mint', label: 'Mint' }, { key: 'lilac', label: 'Lilac' },
  { key: 'peach', label: 'Peach' }, { key: 'rose', label: 'Rose' }, { key: 'butter', label: 'Butter' },
  { key: 'sky', label: 'Sky' }, { key: 'sage', label: 'Sage' },
];
export const MAX_SUBJECTS = 40;
export const MAX_MEETINGS_PER_SUBJECT = 14;
export const NAME_LIMIT = 80;
export const CODE_LIMIT = 20;
export const ROOM_LIMIT = 80;

/** Monday is 0, from the device-local calendar day. */
export const weekdayIndex = (date = new Date()) => (date.getDay() + 6) % 7;
export const minutesOfDay = (date = new Date()) => date.getHours() * 60 + date.getMinutes();

const pad = (value: number) => String(value).padStart(2, '0');
export const toApiTime = (minutes: number) => pad(Math.floor(minutes / 60)) + ':' + pad(minutes % 60);
export function fromApiTime(text: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(String(text));
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function to12Hour(minutes: number) {
  const hour = Math.floor(minutes / 60);
  return { hour: hour % 12 || 12, minute: minutes % 60, period: (hour < 12 ? 'AM' : 'PM') as Period };
}
export function from12Hour(hour: number, minute: number, period: Period) {
  return ((hour % 12) + (period === 'PM' ? 12 : 0)) * 60 + minute;
}

export function formatTime(minutes: number, format: TimeFormat) {
  if (format === '24h') return toApiTime(minutes);
  const { hour, minute, period } = to12Hour(minutes);
  return `${hour}:${pad(minute)} ${period}`;
}
export const formatRange = (start: number, end: number, format: TimeFormat) =>
  `${formatTime(start, format)} – ${formatTime(end, format)}`;

/** What the user typed: `{text:'08:30', period:'AM'}`. The period only matters in 12-hour mode. */
export interface TimeDraft { text: string; period: Period }

export function draftFromMinutes(minutes: number, format: TimeFormat): TimeDraft {
  const { hour, minute, period } = to12Hour(minutes);
  return { text: format === '24h' ? toApiTime(minutes) : pad(hour) + ':' + pad(minute), period };
}

export function parseDraft(draft: TimeDraft, format: TimeFormat): { minutes: number; error?: undefined } | { error: string; minutes?: undefined } {
  const match = /^(\d{1,2})(?::(\d{2}))?$/.exec(String(draft?.text ?? '').trim());
  const hour = match ? Number(match[1]) : NaN;
  const minute = match?.[2] === undefined ? 0 : Number(match[2]);
  if (format === '24h') {
    if (!match || hour > 23 || minute > 59) return { error: 'Enter a time from 00:00 to 23:59.' };
    return { minutes: hour * 60 + minute };
  }
  if (!match || hour < 1 || hour > 12 || minute > 59) return { error: 'Enter a time from 1:00 to 12:59, then choose AM or PM.' };
  return { minutes: from12Hour(hour, minute, draft.period === 'PM' ? 'PM' : 'AM') };
}

/** Switching 12H/24H re-expresses every valid entry; an unfinished entry is left as typed. */
export function convertDraft(draft: TimeDraft, from: TimeFormat, to: TimeFormat): TimeDraft {
  const parsed = parseDraft(draft, from);
  return parsed.error !== undefined ? draft : draftFromMinutes(parsed.minutes, to);
}

// ---- Editor rows: several days can share one time slot ------------------------------------------

export interface MeetingRow { days: number[]; ids: Record<number, number>; start: number; end: number; location: string }

export function groupMeetings(meetings: Meeting[]): MeetingRow[] {
  const rows = new Map<string, MeetingRow>();
  for (const meeting of meetings) {
    const start = fromApiTime(meeting.start) ?? 0;
    const end = fromApiTime(meeting.end) ?? 0;
    const location = meeting.location || '';
    const key = `${start}-${end}-${location}`;
    if (!rows.has(key)) rows.set(key, { days: [], ids: {}, start, end, location });
    const row = rows.get(key)!;
    row.days.push(meeting.weekday);
    row.ids[meeting.weekday] = meeting.id;
  }
  return [...rows.values()].map((row) => ({ ...row, days: row.days.sort((a, b) => a - b) }));
}

export interface MeetingInput { id?: number; weekday: number; start: string; end: string; location: string | null }

export function expandRows(rows: MeetingRow[]): MeetingInput[] {
  return rows.flatMap((row) => [...row.days].sort((a, b) => a - b).map((weekday) => ({
    ...(row.ids?.[weekday] ? { id: row.ids[weekday] } : {}),
    weekday, start: toApiTime(row.start), end: toApiTime(row.end), location: row.location.trim() || null,
  })));
}

export interface DraftRow { key: number; days: number[]; ids: Record<number, number>; start: TimeDraft; end: TimeDraft; location: string }
export interface RowCheck { errors: Partial<Record<'days' | 'start' | 'end' | 'location', string>>; start: number | null; end: number | null; valid: boolean }

export function validateRow(row: DraftRow, format: TimeFormat): RowCheck {
  const errors: RowCheck['errors'] = {};
  const start = parseDraft(row.start, format);
  const end = parseDraft(row.end, format);
  if (!row.days.length) errors.days = 'Choose at least one day.';
  if (start.error !== undefined) errors.start = start.error;
  if (end.error !== undefined) errors.end = end.error;
  if (!errors.start && !errors.end && (end.minutes as number) <= (start.minutes as number)) {
    errors.end = 'End time must be after start time. Overnight classes aren’t supported yet.';
  }
  if (row.location.length > ROOM_LIMIT) errors.location = `Use ${ROOM_LIMIT} characters or fewer.`;
  return { errors, start: start.minutes ?? null, end: end.minutes ?? null, valid: !Object.keys(errors).length };
}

// ---- Day listing and live state -----------------------------------------------------------------

export const roomOf = (subject: Pick<Subject, 'location'>, meeting: Pick<Meeting, 'location'>) =>
  meeting.location || subject.location || '';

export interface DayEntry { id: number; subject: Subject; meeting: Meeting; start: number; end: number }

export function dayEntries(subjects: Subject[], weekday: number): DayEntry[] {
  return subjects.flatMap((subject) => subject.meetings.filter((meeting) => meeting.weekday === weekday).map((meeting) => ({
    id: meeting.id, subject, meeting, start: fromApiTime(meeting.start) ?? 0, end: fromApiTime(meeting.end) ?? 0,
  }))).sort((a, b) => a.start - b.start || a.end - b.end || a.subject.name.localeCompare(b.subject.name) || a.id - b.id);
}

export function nextClassMessage(subjects: Subject[], format: TimeFormat, now = new Date()) {
  const today = weekdayIndex(now);
  const currentMinute = minutesOfDay(now);
  for (let offset = 0; offset <= WEEKDAYS.length; offset++) {
    const weekday = (today + offset) % WEEKDAYS.length;
    if (weekday >= SCHEDULE_DAYS.length) continue;
    const entry = dayEntries(subjects, weekday).find((item) => offset > 0 || item.start > currentMinute);
    if (!entry) continue;
    const time = formatTime(entry.start, format).replace(':00 ', ' ').replace(' ', '');
    return `Your next class is ${entry.subject.name} at ${WEEKDAYS[weekday].short}, ${time}.`;
  }
  return '';
}

export type EntryState = 'ongoing' | 'done' | 'next' | 'later';
export interface LiveState { status: 'none' | 'ongoing' | 'upcoming' | 'finished' | 'other'; byId: Record<number, EntryState> }

export function liveState(entries: DayEntry[], nowMinutes: number): LiveState {
  const byId: Record<number, EntryState> = {};
  if (!entries.length) return { status: 'none', byId };
  const ongoing = entries.filter((entry) => entry.start <= nowMinutes && nowMinutes < entry.end);
  const upcoming = entries.filter((entry) => entry.start > nowMinutes);
  const nextStart = upcoming.length ? Math.min(...upcoming.map((entry) => entry.start)) : null;
  for (const entry of entries) {
    byId[entry.id] = ongoing.includes(entry) ? 'ongoing' : entry.end <= nowMinutes ? 'done'
      : !ongoing.length && entry.start === nextStart ? 'next' : 'later';
  }
  return { status: ongoing.length ? 'ongoing' : upcoming.length ? 'upcoming' : 'finished', byId };
}

export function scheduleStatus(entries: DayEntry[], selectedDay: number, now = new Date()): LiveState {
  if (selectedDay !== weekdayIndex(now)) return { status: entries.length ? 'other' : 'none', byId: {} };
  return liveState(entries, minutesOfDay(now));
}

export function statusMessage(state: LiveState, selectedDay: number, now = new Date()) {
  const isToday = selectedDay === weekdayIndex(now);
  if (state.status === 'none') return isToday ? 'No classes today.' : `No classes on ${WEEKDAYS[selectedDay].long}.`;
  if (state.status === 'finished') return 'All classes finished today.';
  return '';
}

// ---- Overlaps -----------------------------------------------------------------------------------

const conflictSide = (slot: DayEntry): ConflictSide => ({
  subject_id: slot.subject.id, subject: slot.subject.name, meeting_id: slot.id, start: slot.meeting.start, end: slot.meeting.end,
});

export function findConflicts(subjects: Subject[]): Conflict[] {
  const found: Conflict[] = [];
  for (const { key: weekday } of WEEKDAYS) {
    const slots = dayEntries(subjects, weekday);
    slots.forEach((slot, index) => {
      for (const other of slots.slice(index + 1)) {
        if (other.start >= slot.end) break;
        found.push({ weekday, a: conflictSide(slot), b: conflictSide(other) });
      }
    });
  }
  return found;
}

/** Draft overlaps for the editor: the subject being edited replaces its saved version. */
export function conflictsForDraft(draft: Subject, subjects: Subject[]) {
  const id = draft.id ?? 0;
  return findConflicts([draft, ...subjects.filter((subject) => subject.id !== id)])
    .filter((item) => item.a.subject_id === id || item.b.subject_id === id);
}

export function describeConflict(conflict: Conflict, format: TimeFormat) {
  const side = (part: ConflictSide) =>
    `${part.subject} (${formatRange(fromApiTime(part.start) ?? 0, fromApiTime(part.end) ?? 0, format)})`;
  return `${WEEKDAYS[conflict.weekday].short}: ${side(conflict.a)} overlaps ${side(conflict.b)}`;
}

/** Server validation names fields like "body.meetings.0.end"; turn them into plain sentences. */
export function describeScheduleError(message: string) {
  return String(message || 'The schedule could not be saved.')
    .replace(/body\.meetings\.(\d+)\.(start|end|weekday|location)\b[^:]*: (?:Value error, )?/g,
      (_, index, field) => `Meeting ${Number(index) + 1} ${field === 'weekday' ? 'day' : field}: `)
    .replace(/body\.meetings\b[^:]*: (?:Value error, )?/g, 'Meetings: ')
    .replace(/body\.(name|code|instructor|location|color)\b[^:]*: (?:Value error, )?/g, (_, field) => `${field}: `);
}
