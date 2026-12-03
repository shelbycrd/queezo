import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { keys, useApi, useInvalidate } from '../../api/hooks';
import type { MeetingInput, SavedSchedule, ScheduleColor, ScheduleSnapshot, Subject, TimeFormat } from './logic';

export interface SubjectBody {
  name: string; code: string | null; instructor: string | null; location: string | null; color: ScheduleColor; meetings: MeetingInput[];
}
export interface HistoryEntry { id: number; archived_at: string; subject_count: number }

/** One shared snapshot for Home, the schedule screen, the subject editor and deadline subjects. */
export function useSchedule() {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: keys.schedule(userId),
    queryFn: ({ signal }) => api.get<ScheduleSnapshot>('/api/schedule', { signal }),
    enabled: signedIn,
  });
}

export function useScheduleWrites() {
  const { api, userId } = useApi();
  const client = useQueryClient();
  const invalidate = useInvalidate();
  // Writes return the whole snapshot; adopting it avoids a refetch and keeps every screen consistent.
  const adopt = (response: ScheduleSnapshot | SavedSchedule) => {
    const { time_format, subjects, conflicts } = response;
    client.setQueryData(keys.schedule(userId), { time_format, subjects, conflicts });
    void client.invalidateQueries({ queryKey: keys.scheduleHistory(userId) });
    invalidate('deadlines'); // Deadlines embed subject names and colors.
  };
  return {
    save: useMutation({
      mutationFn: ({ id, body }: { id: number | null; body: SubjectBody }) => id
        ? api.put<SavedSchedule>(`/api/schedule/subjects/${id}`, body)
        : api.post<SavedSchedule>('/api/schedule/subjects', body),
      onSuccess: adopt,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.delete<ScheduleSnapshot>(`/api/schedule/subjects/${id}`), onSuccess: adopt }),
    clear: useMutation({ mutationFn: () => api.delete<ScheduleSnapshot>('/api/schedule'), onSuccess: adopt }),
    restore: useMutation({ mutationFn: (id: number) => api.post<ScheduleSnapshot>(`/api/schedule/history/${id}/restore`), onSuccess: adopt }),
    /** Applies at once everywhere and is saved to the account; reverts if the server refuses. */
    setFormat: useMutation({
      mutationFn: (format: TimeFormat) => api.put<{ time_format: TimeFormat }>('/api/schedule/preferences', { time_format: format }),
      onMutate: (format) => {
        const previous = client.getQueryData<ScheduleSnapshot>(keys.schedule(userId));
        if (previous) client.setQueryData(keys.schedule(userId), { ...previous, time_format: format });
        return { previous };
      },
      onError: (_error, _format, context) => {
        const previous = context?.previous;
        if (previous) {
          client.setQueryData(keys.schedule(userId), (current: ScheduleSnapshot | undefined) =>
            current ? { ...current, time_format: previous.time_format } : current);
        }
      },
    }),
  };
}

export function useScheduleHistory(enabled = true) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: keys.scheduleHistory(userId),
    queryFn: ({ signal }) => api.get<{ entries: HistoryEntry[]; limit: number }>('/api/schedule/history', { signal }),
    enabled: signedIn && enabled,
  });
}

export function useScheduleArchive(id: number | null) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.scheduleHistory(userId), id],
    queryFn: ({ signal }) => api.get<{ subjects: Subject[] }>(`/api/schedule/history/${id}`, { signal }),
    enabled: signedIn && id !== null,
  });
}
