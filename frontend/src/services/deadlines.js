export const TYPES = {
  assignment:'Assignment', quiz:'Quiz', examination:'Examination', project:'Project', presentation:'Presentation', other:'Other',
};
export const PRIORITIES = {low:'Low', medium:'Medium', high:'High'};
export const STATUSES = {pending:'Pending', in_progress:'In Progress', completed:'Completed'};
export const URGENCY_LABELS = {overdue:'Overdue', today:'Due Today', soon:'Due Soon', upcoming:'Upcoming'};
export const REMINDER_PRESETS = [[1440, '1 day before'], [180, '3 hours before'], [0, 'At deadline']];
export const MAX_OFFSET = 10080;
const HOUR = 60 * 60 * 1000;
const pad = number => String(number).padStart(2, '0');

export const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
export const localDateKey = date => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
const dateFormatter = new Intl.DateTimeFormat(undefined, {dateStyle:'medium', timeZone:'UTC'});
const monthFormatter = new Intl.DateTimeFormat(undefined, {month:'long', year:'numeric', timeZone:'UTC'});
const dateAtUtc = key => new Date(key + 'T00:00:00Z');
export const dateLabel = key => dateFormatter.format(dateAtUtc(key));
export const monthLabel = key => monthFormatter.format(dateAtUtc(key + '-01'));
export const dateTimeLabel = value => new Date(value).toLocaleString(undefined, {dateStyle:'medium', timeStyle:'short'});

export function urgency(item, now = new Date()) {
  if (item.status === 'completed') return null;
  const due = new Date(item.due_at);
  if (due < now) return 'overdue';
  if (localDateKey(due) === localDateKey(now)) return 'today';
  return due - now <= 72 * HOUR ? 'soon' : 'upcoming';
}

// Compare calendar days separately from exact instants, including days around DST changes.
export function groupDeadlines(items, now = new Date()) {
  const dayLength = 24 * HOUR;
  const today = dateAtUtc(localDateKey(now));
  const daysLeft = (7 - today.getUTCDay()) % 7;
  const groups = ['Overdue', 'Today', 'Tomorrow', 'This Week', 'Later'].map(label => ({label, items:[]}));

  for (const item of [...items].sort((a, b) => Date.parse(a.due_at) - Date.parse(b.due_at) || a.id - b.id)) {
    if (item.status === 'completed') continue;
    const due = new Date(item.due_at);
    const days = (dateAtUtc(localDateKey(due)) - today) / dayLength;
    const index = due < now ? 0 : days === 0 ? 1 : days === 1 ? 2 : days <= daysLeft ? 3 : 4;
    groups[index].items.push(item);
  }
  return groups.filter(group => group.items.length);
}

export function monthDays(month) {
  const first = dateAtUtc(month + '-01');
  const days = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const leading = (first.getUTCDay() + 6) % 7;
  const cells = Array.from({length:Math.ceil((leading + days) / 7) * 7}, (_, index) => {
    const day = index - leading + 1;
    return day > 0 && day <= days ? month + '-' + pad(day) : null;
  });
  return {
    from:month + '-01', to:month + '-' + pad(days),
    weeks:Array.from({length:cells.length / 7}, (_, index) => cells.slice(index * 7, index * 7 + 7)),
  };
}

export function shiftMonth(month, direction) {
  const date = dateAtUtc(month + '-01');
  date.setUTCMonth(date.getUTCMonth() + direction);
  const next = date.toISOString().slice(0,7);
  return next >= '1900-01' && next <= '9998-12' ? next : month;
}

export function deadlineQuery(filters, options = {}) {
  const fields = {...filters, ...options};
  const query = new URLSearchParams(Object.entries(fields).filter(([, value]) => value !== '' && value != null));
  return '/deadlines?' + query;
}

export function parseOffsets(text) {
  if (!text.trim()) return [];
  const parts = text.split(',').map(part => part.trim());
  if (parts.length > 5 || parts.some(part => !/^\d+$/.test(part) || Number(part) > MAX_OFFSET)) return null;
  return [...new Set(parts.map(Number))].sort((a,b) => b - a);
}

export function upcomingDeadlines(items, limit = 4) {
  return items.filter(item => item.status !== 'completed')
    .sort((a,b) => Date.parse(a.due_at) - Date.parse(b.due_at) || a.id - b.id).slice(0,limit);
}

export function savedView(browser, ownerId) {
  try { return browser.localStorage.getItem('queezo.deadlines.view.' + ownerId) === 'calendar' ? 'calendar' : 'list'; }
  catch { return 'list'; }
}

export function rememberView(browser, ownerId, mode) {
  try { browser.localStorage.setItem('queezo.deadlines.view.' + ownerId, mode); }
  catch { /* Browser storage can be unavailable. */ }
}
