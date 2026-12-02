import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '../../api/client';
import type { Deck } from '../../api/types';
import { useAuthController, useUser } from '../../auth/AuthProvider';

/** Keyed by user id so one account's decks can never be served to another. */
export const decksKey = (userId: number) => ['decks', userId] as const;

export const fetchDecks = (api: ApiClient, signal?: AbortSignal) => api.get<Deck[]>('/api/decks', { signal });

export function useDecks() {
  const { api } = useAuthController();
  const user = useUser();
  return useQuery({
    queryKey: decksKey(user?.id ?? -1),
    queryFn: ({ signal }) => fetchDecks(api, signal),
    enabled: user !== null,
  });
}
