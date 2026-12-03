import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useAuthController, useUser } from '../auth/AuthProvider';

/**
 * Every query key starts with a domain and the signed-in user's id, so one account's cached data can
 * never be served to another, and a whole domain can be invalidated at once after a write.
 */
export const keys = {
  decks: (u: number) => ['decks', u] as const,
  deck: (u: number, id: number) => ['decks', u, 'deck', id] as const,
  cards: (u: number, id: number) => ['decks', u, 'cards', id] as const,
  sessions: (u: number, id: number) => ['decks', u, 'sessions', id] as const,
  dashboard: (u: number) => ['dashboard', u] as const,
  activity: (u: number) => ['dashboard', u, 'activity'] as const,
  schedule: (u: number) => ['schedule', u] as const,
  scheduleHistory: (u: number) => ['schedule', u, 'history'] as const,
  deadlines: (u: number) => ['deadlines', u] as const,
  profile: (u: number) => ['profile', u] as const,
};

export function useApi() {
  const { api } = useAuthController();
  const user = useUser();
  return { api, userId: user?.id ?? -1, signedIn: user !== null };
}

/** Invalidate whole domains after a write. Decks and cards also change the Home statistics. */
export function useInvalidate() {
  const client = useQueryClient();
  const { userId } = useApi();
  return useCallback((...domains: ('decks' | 'dashboard' | 'schedule' | 'deadlines' | 'profile')[]) => {
    for (const domain of domains) void client.invalidateQueries({ queryKey: [domain, userId] });
  }, [client, userId]);
}
