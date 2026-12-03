import { useQuery } from '@tanstack/react-query';
import type { ApiClient } from '../../api/client';
import { keys, useApi } from '../../api/hooks';
import type { Deck } from '../../api/types';

/** Keyed by user id so one account's decks can never be served to another. */
export const decksKey = keys.decks;

export const fetchDecks = (api: ApiClient, signal?: AbortSignal) => api.get<Deck[]>('/api/decks', { signal });

export function useDecks() {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: decksKey(userId),
    queryFn: ({ signal }) => fetchDecks(api, signal),
    enabled: signedIn,
  });
}
