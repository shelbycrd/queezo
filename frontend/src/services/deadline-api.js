import {ref} from 'vue';
import {api} from '../../js/api.js';
import {deadlineQuery} from './deadlines.js';

export const deadlineChanges = ref(0);
export const listDeadlines = (filters, options, signal) => api(deadlineQuery(filters, options), {signal});
export const loadDeadlineSummary = signal => api('/deadlines/summary', {signal});
export const getDeadline = (id, signal) => api('/deadlines/' + id, {signal});
export const loadDeadlinePreferences = signal => api('/deadlines/preferences', {signal});
export const checkDeadlineReminders = signal => api('/deadlines/reminders/check', {method:'POST', signal});
export const dismissDeadlineReminder = (id, signal) => api('/deadlines/reminders/' + id, {method:'DELETE', signal});

async function change(path, method, body) {
  const result = await api(path, {method, body});
  deadlineChanges.value++;
  return result;
}

export const saveDeadline = (id, body) => id ? change('/deadlines/' + id, 'PATCH', body) : change('/deadlines', 'POST', body);
export const deleteDeadline = id => change('/deadlines/' + id, 'DELETE');
export const saveDeadlinePreferences = body => change('/deadlines/preferences', 'PUT', body);
