// Mirrors frontend/tests/deadlines.test.mjs.
import { dateLabel, deadlineQuery, groupDeadlines, isDateKey, localDateKey, monthDays, offsetLabel, parseOffsets, shiftMonth, urgency, type Deadline } from '../logic';

const item = (id: number, due_at: string, status: Deadline['status'] = 'pending') => ({ id, due_at, status }) as Deadline;
const local = (day: number, hour: number) => new Date(2026, 10, day, hour);

test('urgency uses the exact due instant, local today and the next 72 hours', () => {
  const now = local(28, 12);
  expect(urgency(item(1, local(28, 11).toISOString()), now)).toBe('overdue');
  expect(urgency(item(2, now.toISOString()), now)).toBe('today');
  expect(urgency(item(3, local(28, 18).toISOString(), 'in_progress'), now)).toBe('today');
  expect(urgency(item(4, local(30, 18).toISOString()), now)).toBe('soon');
  expect(urgency(item(5, local(28, 11).toISOString(), 'completed'), now)).toBeNull();
  expect(urgency(item(6, new Date(2026, 11, 2, 12).toISOString()), now)).toBe('upcoming');
});

test('active groups omit empty sections, ignore completed tasks, and sort by due instant', () => {
  const now = local(25, 12);
  const rows = [
    item(5, local(28, 11).toISOString()), item(3, local(25, 18).toISOString()), item(4, local(26, 11).toISOString()),
    item(2, local(25, 13).toISOString()), item(1, local(25, 11).toISOString()), item(7, new Date(2026, 11, 1, 12).toISOString()),
    item(6, local(25, 10).toISOString(), 'completed'),
  ];
  expect(groupDeadlines(rows, now).map((group) => [group.label, group.items.map((row) => row.id)])).toEqual([
    ['Overdue', [1]], ['Today', [2, 3]], ['Tomorrow', [4]], ['This Week', [5]], ['Later', [7]],
  ]);
});

test('calendar uses Monday-first full weeks and handles year changes and leap days', () => {
  const grid = monthDays('2028-02');
  expect([grid.from, grid.to]).toEqual(['2028-02-01', '2028-02-29']);
  expect(grid.weeks[0]).toEqual([null, '2028-02-01', '2028-02-02', '2028-02-03', '2028-02-04', '2028-02-05', '2028-02-06']);
  expect(grid.weeks.flat().filter(Boolean)).toHaveLength(29);
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  expect(shiftMonth('1900-01', -1)).toBe('1900-01');
  expect(shiftMonth('9998-12', 1)).toBe('9998-12');
  expect(localDateKey(new Date(2026, 0, 2, 1, 15))).toBe('2026-01-02');
});

test('the entered calendar date is shown, not the device-local day of the instant', () => {
  expect(dateLabel('2027-01-01')).toBe('Jan 1, 2027');
  expect(dateLabel('2026-12-31')).not.toBe(dateLabel('2027-01-01'));
});

test('list, calendar and day queries carry the same filters and drop empty ones', () => {
  const filters = { subject_id: 12, type: 'quiz', status: 'in_progress', priority: 'high' };
  for (const options of [{ limit: 25, offset: 25 }, { calendar: true, due_from: '2026-11-01', due_to: '2026-11-30' }]) {
    const params = new URL(deadlineQuery({ ...filters, ...options }), 'http://localhost').searchParams;
    for (const [key, value] of Object.entries(filters)) expect(params.get(key)).toBe(String(value));
  }
  expect(new URL(deadlineQuery({ subject_id: '', status: 'completed' }), 'http://localhost').searchParams.has('subject_id')).toBe(false);
  expect(deadlineQuery({})).toBe('/api/deadlines');
});

test('reminder offsets support zero, reject invalid values, and normalize duplicates', () => {
  expect(parseOffsets(' 180, 0, 1440, 180 ')).toEqual([1440, 180, 0]);
  expect(parseOffsets('')).toEqual([]);
  for (const text of ['1.5', '-1', '0,', '10081', '1,2,3,4,5,6']) expect(parseOffsets(text)).toBeNull();
  expect([offsetLabel(1440), offsetLabel(0), offsetLabel(2880), offsetLabel(60), offsetLabel(45)])
    .toEqual(['1 day before', 'At deadline', '2 days before', '1 hour before', '45 minutes before']);
});

test('dates must be real calendar days within the server range', () => {
  expect(isDateKey('2028-02-29')).toBe(true);
  for (const value of ['2027-02-29', '2026-13-01', '1899-12-31', '9999-01-01', '2026-1-1', '']) expect(isDateKey(value)).toBe(false);
});
