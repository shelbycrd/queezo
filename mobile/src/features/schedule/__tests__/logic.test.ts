// Mirrors frontend/tests/schedule.test.mjs so web and mobile apply the same schedule rules.
import {
  conflictsForDraft, convertDraft, dayEntries, describeConflict, describeScheduleError, draftFromMinutes, expandRows, findConflicts,
  formatRange, formatTime, from12Hour, fromApiTime, groupMeetings, liveState, minutesOfDay, nextClassMessage, parseDraft, roomOf,
  scheduleStatus, statusMessage, to12Hour, toApiTime, validateRow, weekdayIndex, type DraftRow, type Meeting, type Subject,
} from '../logic';

const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute); // Nov 23 2026 is a Monday
const subject = (id: number, name: string, meetings: Meeting[], extra: Partial<Subject> = {}): Subject =>
  ({ id, name, code: null, instructor: null, color: 'blue', location: '', meetings, ...extra });
const meeting = (id: number, weekday: number, start: string, end: string, location: string | null = null): Meeting => ({ id, weekday, start, end, location });
const row = (overrides: Partial<DraftRow>): DraftRow => ({
  key: 1, ids: {}, days: [0], location: '', start: { text: '08:00', period: 'AM' }, end: { text: '09:30', period: 'AM' }, ...overrides,
});

test('the selected day comes from the device-local calendar, Monday first', () => {
  expect(weekdayIndex(at(23, 9))).toBe(0);
  expect(weekdayIndex(at(27, 23, 59))).toBe(4);
  expect(weekdayIndex(at(28, 0, 1))).toBe(5);
  expect(weekdayIndex(at(29, 12))).toBe(6);
  expect(minutesOfDay(at(23, 13, 45))).toBe(825);
});

test('the next-class summary skips Sunday and wraps to the next week', () => {
  const subjects = [
    subject(1, 'Physics', [meeting(1, 4, '15:00', '16:00')]),
    subject(2, 'Lab', [meeting(2, 6, '08:00', '09:00')]),
    subject(3, 'Biology', [meeting(3, 0, '09:30', '10:00')]),
  ];
  expect(nextClassMessage(subjects, '12h', at(27, 14, 59))).toBe('Your next class is Physics at Fri, 3PM.');
  expect(nextClassMessage(subjects, '24h', at(27, 15))).toBe('Your next class is Biology at Mon, 09:30.');
  expect(nextClassMessage([subjects[1]], '12h', at(29, 7))).toBe('');
});

test('12-hour conversion handles midnight and noon and round-trips every minute', () => {
  expect(to12Hour(0)).toEqual({ hour: 12, minute: 0, period: 'AM' });
  expect(to12Hour(720)).toEqual({ hour: 12, minute: 0, period: 'PM' });
  expect(from12Hour(12, 0, 'AM')).toBe(0);
  expect(from12Hour(11, 59, 'PM')).toBe(1439);
  for (let minutes = 0; minutes < 1440; minutes++) {
    const { hour, minute, period } = to12Hour(minutes);
    expect(from12Hour(hour, minute, period)).toBe(minutes);
    expect(fromApiTime(toApiTime(minutes))).toBe(minutes);
  }
  expect(fromApiTime('24:00')).toBeNull();
  expect(fromApiTime('8:00')).toBeNull();
});

test('times display in the chosen format', () => {
  expect(formatTime(810, '12h')).toBe('1:30 PM');
  expect(formatTime(0, '24h')).toBe('00:00');
  expect(formatRange(480, 570, '12h')).toBe('8:00 AM – 9:30 AM');
  expect(formatRange(480, 570, '24h')).toBe('08:00 – 09:30');
});

test('typed times are parsed per format and bad entries get clear errors', () => {
  expect(parseDraft({ text: '08:30', period: 'AM' }, '12h').minutes).toBe(510);
  expect(parseDraft({ text: '8', period: 'PM' }, '12h').minutes).toBe(1200);
  expect(parseDraft({ text: '12:00', period: 'AM' }, '12h').minutes).toBe(0);
  expect(parseDraft({ text: '13:00', period: 'AM' }, '24h').minutes).toBe(780);
  for (const text of ['13:00', '0:30', '9:60', 'ab', '', '1:2']) expect(parseDraft({ text, period: 'AM' }, '12h').error).toBeTruthy();
  for (const text of ['24:00', '9:60', 'noon', '']) expect(parseDraft({ text, period: 'AM' }, '24h').error).toBeTruthy();
});

test('switching 12H/24H keeps every valid value and leaves unfinished entries alone', () => {
  for (const minutes of [0, 30, 480, 720, 750, 1380, 1439]) {
    const twelve = draftFromMinutes(minutes, '12h');
    const twentyFour = convertDraft(twelve, '12h', '24h');
    expect(parseDraft(twentyFour, '24h').minutes).toBe(minutes);
    expect(convertDraft(twentyFour, '24h', '12h')).toEqual(twelve);
  }
  const unfinished = { text: '8:', period: 'PM' as const };
  expect(convertDraft(unfinished, '12h', '24h')).toBe(unfinished);
});

test('a row needs days, valid times, and an end after the start (no overnight)', () => {
  const ok = validateRow(row({}), '12h');
  expect([ok.start, ok.end, ok.valid]).toEqual([480, 570, true]);
  expect(validateRow(row({ days: [] }), '12h').errors.days).toMatch(/at least one day/);
  expect(validateRow(row({ end: { text: '08:00', period: 'AM' } }), '12h').errors.end).toMatch(/after start time/);
  expect(validateRow(row({ start: { text: '11:00', period: 'PM' }, end: { text: '01:00', period: 'AM' } }), '12h').errors.end).toMatch(/Overnight/);
  expect(validateRow(row({ end: { text: '12:00', period: 'AM' } }), '12h').errors.end).toMatch(/after start time/);
  expect(validateRow(row({ location: 'x'.repeat(81) }), '12h').errors.location).toMatch(/80/);
});

test('days that share a time become one editor row and expand back with kept ids', () => {
  const meetings = [meeting(10, 0, '08:00', '09:30'), meeting(11, 2, '13:00', '15:00', 'Computer Lab'), meeting(12, 4, '08:00', '09:30')];
  const rows = groupMeetings(meetings);
  expect(rows).toHaveLength(2);
  expect([rows[0].days, rows[0].start, rows[0].end, rows[0].ids]).toEqual([[0, 4], 480, 570, { 0: 10, 4: 12 }]);
  expect(expandRows(rows).map((item) => [item.id, item.weekday, item.start, item.end, item.location]))
    .toEqual([[10, 0, '08:00', '09:30', null], [12, 4, '08:00', '09:30', null], [11, 2, '13:00', '15:00', 'Computer Lab']]);
  rows[0].days = [0, 1];
  expect(expandRows(rows).filter((item) => item.start === '08:00').map((item) => [item.weekday, item.id])).toEqual([[0, 10], [1, undefined]]);
});

test('a day lists classes chronologically with room overrides', () => {
  const a = subject(1, 'Biology', [meeting(1, 0, '13:00', '14:00')], { location: 'Lab' });
  const b = subject(2, 'Algebra', [meeting(2, 0, '08:00', '09:00', 'Room 9'), meeting(3, 1, '08:00', '09:00')]);
  expect(dayEntries([a, b], 0).map((entry) => entry.subject.name)).toEqual(['Algebra', 'Biology']);
  expect([roomOf(a, a.meetings[0]), roomOf(b, b.meetings[0]), roomOf(b, b.meetings[1])]).toEqual(['Lab', 'Room 9', '']);
});

const sample = () => dayEntries([
  subject(1, 'Calculus', [meeting(1, 0, '08:00', '09:30')]), subject(2, 'Physics', [meeting(2, 0, '10:00', '11:30')]),
  subject(3, 'Seminar', [meeting(3, 0, '10:00', '10:30')]), subject(4, 'Lab', [meeting(4, 0, '14:00', '15:00')]),
], 0);

test('live state flags ongoing, next and finished classes', () => {
  expect(liveState(sample(), 480).byId[1]).toBe('ongoing');
  expect(liveState(sample(), 570).byId[1]).toBe('done');
  const between = liveState(sample(), 9 * 60 + 45);
  expect([between.byId[1], between.byId[2], between.byId[3], between.byId[4]]).toEqual(['done', 'next', 'next', 'later']);
  const overlap = liveState(sample(), 10 * 60 + 15);
  expect([overlap.byId[2], overlap.byId[3], overlap.byId[4]]).toEqual(['ongoing', 'ongoing', 'later']);
  expect(liveState(sample(), 15 * 60).status).toBe('finished');
  expect(liveState([], 600).status).toBe('none');
});

test('status messages and other-day views match the website', () => {
  const monday = at(23, 15, 30);
  expect(statusMessage(scheduleStatus(sample(), 0, monday), 0, monday)).toBe('All classes finished today.');
  expect(statusMessage(scheduleStatus([], 0, monday), 0, monday)).toBe('No classes today.');
  expect(statusMessage(scheduleStatus([], 3, monday), 3, monday)).toBe('No classes on Thursday.');
  expect(scheduleStatus(sample(), 1, at(23, 10, 15))).toEqual({ status: 'other', byId: {} });
});

test('overlaps are found per weekday; touching ends and other days are fine', () => {
  const calculus = subject(1, 'Calculus', [meeting(1, 0, '10:00', '11:30')]);
  const chemistry = subject(2, 'Chemistry', [meeting(2, 0, '11:30', '12:30'), meeting(3, 1, '10:00', '11:00')]);
  expect(findConflicts([calculus, chemistry])).toEqual([]);
  const physics = subject(3, 'Physics', [meeting(4, 0, '11:00', '12:00')]);
  const found = findConflicts([calculus, chemistry, physics]);
  expect(found.map((item) => [item.a.subject, item.b.subject])).toEqual([['Calculus', 'Physics'], ['Physics', 'Chemistry']]);
  expect(describeConflict(found[0], '12h')).toBe('Mon: Calculus (10:00 AM – 11:30 AM) overlaps Physics (11:00 AM – 12:00 PM)');
  expect(describeConflict(found[0], '24h')).toBe('Mon: Calculus (10:00 – 11:30) overlaps Physics (11:00 – 12:00)');
});

test('an edited draft replaces its saved version when checking for overlaps', () => {
  const calculus = subject(1, 'Calculus', [meeting(1, 0, '10:00', '11:30')]);
  const physics = subject(2, 'Physics', [meeting(2, 0, '13:00', '14:00')]);
  expect(conflictsForDraft(subject(2, 'Physics', [meeting(-1, 0, '11:00', '12:00')]), [calculus, physics])).toHaveLength(1);
  expect(conflictsForDraft(subject(2, 'Physics', [meeting(-1, 0, '12:00', '13:00')]), [calculus, physics])).toHaveLength(0);
  expect(conflictsForDraft(subject(0, 'New', [meeting(-1, 0, '13:30', '15:00')]), [calculus, physics])).toHaveLength(1);
});

test('server validation messages become readable', () => {
  expect(describeScheduleError('body.meetings.1.end: Value error, End time must be after start time.')).toBe('Meeting 2 end: End time must be after start time.');
  expect(describeScheduleError('body.name: String should have at least 1 character')).toBe('name: String should have at least 1 character');
  expect(describeScheduleError('')).toBe('The schedule could not be saved.');
});
