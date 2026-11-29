import {test} from 'node:test';
import assert from 'node:assert/strict';
import {dateLabel, dateTimeLabel, deadlineQuery, groupDeadlines, localDateKey, monthDays, parseOffsets, rememberView, savedView, shiftMonth,
  upcomingDeadlines, urgency} from '../src/services/deadlines.js';

const item = (id, due_at, status = 'pending') => ({id, due_at, status});
const local = (day, hour) => new Date(2026, 10, day, hour);

test('urgency uses the exact due instant, local today and the next 72 hours', () => {
  const now = local(28,12);
  assert.equal(urgency(item(1,local(28,11).toISOString()), now),'overdue');
  assert.equal(urgency(item(2,now.toISOString()), now),'today');
  assert.equal(urgency(item(3,local(28,18).toISOString(),'in_progress'), now),'today');
  assert.equal(urgency(item(4,local(30,18).toISOString()), now),'soon');
  assert.equal(urgency(item(5,local(28,11).toISOString(),'completed'), now),null);
  assert.equal(urgency(item(6,new Date(2026,11,2,12).toISOString()), now),'upcoming');
});

test('active groups omit empty sections, ignore completed tasks, and sort by due instant', () => {
  const now = local(25, 12);
  const rows = [
    item(5, local(28, 11).toISOString()), item(3, local(25, 18).toISOString()),
    item(4, local(26, 11).toISOString()), item(2, local(25, 13).toISOString()),
    item(1, local(25, 11).toISOString()), item(7, new Date(2026, 11, 1, 12).toISOString()),
    item(6, local(25, 10).toISOString(), 'completed'),
  ];
  assert.deepEqual(groupDeadlines(rows, now).map(group => [group.label, group.items.map(row => row.id)]), [
    ['Overdue', [1]], ['Today', [2, 3]], ['Tomorrow', [4]], ['This Week', [5]], ['Later', [7]],
  ]);
  assert.deepEqual(groupDeadlines([rows[0]], now).map(group => group.label), ['This Week']);
});

test('history formats completion with both a date and local time', () => {
  const completed = local(28, 16);
  const label = dateTimeLabel(completed.toISOString());
  assert.ok(label.includes(completed.toLocaleDateString(undefined, {dateStyle:'medium'})));
  assert.ok(label.includes(completed.toLocaleTimeString(undefined, {timeStyle:'short'})));
});

test('Home shows the first four unfinished deadlines in urgency and due-time order', () => {
  const rows = [item(5,local(30,12)), item(1,local(28,15)), item(4,local(27,12)),
    item(6,local(29,12)), item(0,local(26,12),'completed'), item(3,local(28,16),'in_progress')];
  assert.deepEqual(upcomingDeadlines(rows).map(row => row.id),[4,1,3,6]);
  assert.equal(rows[0].id,5);
});

test('calendar uses Monday-first full weeks and handles year changes and leap days', () => {
  const grid = monthDays('2028-02');
  assert.equal(grid.from,'2028-02-01');
  assert.equal(grid.to,'2028-02-29');
  assert.deepEqual(grid.weeks[0],[null,'2028-02-01','2028-02-02','2028-02-03','2028-02-04','2028-02-05','2028-02-06']);
  assert.equal(grid.weeks.flat().filter(Boolean).length,29);
  assert.equal(shiftMonth('2026-12',1),'2027-01');
  assert.equal(shiftMonth('2026-01',-1),'2025-12');
  assert.equal(shiftMonth('1900-01',-1),'1900-01');
  assert.equal(shiftMonth('9998-12',1),'9998-12');
  assert.equal(localDateKey(new Date(2026,0,2,1,15)),'2026-01-02');
});

test('Home orders deadlines across years by due instant and preserves each entered calendar date', () => {
  const rows = [
    {...item(1, '2027-01-01T08:30:00Z'), due_date:'2027-01-01', timezone:'America/Los_Angeles'},
    {...item(2, '2026-12-31T16:30:00Z', 'in_progress'), due_date:'2027-01-01', timezone:'Asia/Manila'},
    {...item(3, '2026-12-31T19:00:00Z'), due_date:'2026-12-31', timezone:'UTC'},
    {...item(4, '2026-12-31T15:00:00Z', 'completed'), due_date:'2026-12-31', timezone:'UTC'},
  ];
  const [first, second, third] = upcomingDeadlines(rows);
  assert.deepEqual([first.id, second.id, third.id], [2, 3, 1]);
  const format = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeZone:'Asia/Manila'});
  assert.equal(dateLabel(first.due_date), format.format(new Date(first.due_at)));
  assert.notEqual(dateLabel(first.due_date), dateLabel(second.due_date));
  assert.equal(urgency(first, new Date('2026-12-31T17:00:00Z')), 'overdue');
});

test('list, calendar and selected day use the same subject, type, status and priority filters', () => {
  const filters = {subject_id:12,type:'quiz',status:'in_progress',priority:'high'};
  const load = options => new URL(deadlineQuery(filters,options),'http://localhost').searchParams;
  for (const options of [{limit:25,offset:25},{calendar:true,due_from:'2026-11-01',due_to:'2026-11-30'},
    {due_from:'2026-11-28',due_to:'2026-11-28'}]) {
    for (const [key,value] of Object.entries(filters)) assert.equal(load(options).get(key),String(value));
  }
  assert.equal(new URL(deadlineQuery({subject_id:'',status:'completed'}),'http://localhost').searchParams.has('subject_id'),false);
});

test('reminder offsets support zero, reject invalid values, and normalize duplicates', () => {
  assert.deepEqual(parseOffsets(' 180, 0, 1440, 180 '),[1440,180,0]);
  assert.deepEqual(parseOffsets(''),[]);
  for (const text of ['1.5','-1','0,','10081','1,2,3,4,5,6']) assert.equal(parseOffsets(text),null);
});

test('dashboard list choice defaults to List and is isolated by account', () => {
  const map = new Map();
  const browser = {localStorage:{getItem:key => map.get(key),setItem:(key,value) => map.set(key,value)}};
  assert.equal(savedView(browser,1),'list');
  rememberView(browser,1,'calendar');
  assert.equal(savedView(browser,1),'calendar');
  assert.equal(savedView(browser,2),'list');
  assert.equal(savedView(null,2),'list');
});
