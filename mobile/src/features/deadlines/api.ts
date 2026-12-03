import { useMutation, useQuery } from '@tanstack/react-query';
import { keys, useApi, useInvalidate } from '../../api/hooks';
import {
  deadlineQuery, type CalendarDay, type Deadline, type DeadlineFilters, type DeadlinePage, type DeadlineSummary,
  type ReminderNotification, type ReminderPreferences,
} from './logic';

export function useDeadlineList(filters: DeadlineFilters, enabled = true) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.deadlines(userId), 'list', filters],
    queryFn: ({ signal }) => api.get<DeadlinePage>(deadlineQuery(filters), { signal }),
    enabled: signedIn && enabled,
  });
}

export function useDeadlineCalendar(filters: DeadlineFilters, from: string, to: string, enabled = true) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.deadlines(userId), 'calendar', filters, from, to],
    queryFn: ({ signal }) => api.get<{ days: CalendarDay[] }>(deadlineQuery({ ...filters, calendar: true, due_from: from, due_to: to }), { signal }),
    enabled: signedIn && enabled,
  });
}

export function useDeadlineSummary() {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.deadlines(userId), 'summary'],
    queryFn: ({ signal }) => api.get<DeadlineSummary>('/api/deadlines/summary', { signal }),
    enabled: signedIn,
  });
}

export function useDeadline(id: number | null) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.deadlines(userId), 'item', id],
    queryFn: ({ signal }) => api.get<Deadline>(`/api/deadlines/${id}`, { signal }),
    enabled: signedIn && id !== null,
  });
}

export function useReminderPreferences() {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.deadlines(userId), 'preferences'],
    queryFn: ({ signal }) => api.get<ReminderPreferences>('/api/deadlines/preferences', { signal }),
    enabled: signedIn,
  });
}

/**
 * In-app reminders, as the website's bell: POST /reminders/check records due deliveries (rate-limited
 * server-side to every 30 s) and returns the undismissed ones. Native notifications come in a later phase.
 */
export function useReminders() {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.deadlines(userId), 'reminders'],
    queryFn: () => api.post<{ notifications: ReminderNotification[]; unread_count: number }>('/api/deadlines/reminders/check'),
    enabled: signedIn,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });
}

export function useDeadlineWrites() {
  const { api } = useApi();
  const invalidate = useInvalidate();
  const changed = () => invalidate('deadlines');
  return {
    save: useMutation({
      mutationFn: ({ id, body }: { id: number | null; body: Record<string, unknown> }) => id
        ? api.patch<Deadline>(`/api/deadlines/${id}`, body)
        : api.post<Deadline>('/api/deadlines', body),
      onSuccess: changed,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.delete(`/api/deadlines/${id}`), onSuccess: changed }),
    savePreferences: useMutation({
      mutationFn: (body: ReminderPreferences) => api.put<ReminderPreferences>('/api/deadlines/preferences', body),
      onSuccess: changed,
    }),
    dismissReminder: useMutation({ mutationFn: (id: number) => api.delete(`/api/deadlines/reminders/${id}`), onSuccess: changed }),
  };
}
