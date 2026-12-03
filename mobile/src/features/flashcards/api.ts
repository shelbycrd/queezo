import { useMutation, useQuery } from '@tanstack/react-query';
import { keys, useApi, useInvalidate } from '../../api/hooks';
import type { Deck } from '../../api/types';
import type { McSession } from '../study/multipleChoice';
import type { Card, ImportCard, Visibility } from './logic';

export interface ClassicSummary {
  session_id: string; deck_id: number; deck_title: string; status: 'active' | 'completed' | 'exited';
  total_unique_cards: number; total_cards: number; total_reviews: number; easy_count: number; normal_count: number;
  hard_count: number; started_at: string; completed_at: string | null; duration_seconds: number;
}

export function useDeck(id: number) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: keys.deck(userId, id),
    queryFn: ({ signal }) => api.get<Deck>(`/api/decks/${id}`, { signal }),
    enabled: signedIn && id > 0,
  });
}

export function useCards(deckId: number) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: keys.cards(userId, deckId),
    queryFn: ({ signal }) => api.get<Card[]>(`/api/decks/${deckId}/cards`, { signal }),
    enabled: signedIn && deckId > 0,
  });
}

/** Latest Classic and Multiple-Choice sessions for the deck, as the website's "Previous Session". */
export function useRecentSessions(deckId: number, limit = 1) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: [...keys.sessions(userId, deckId), limit],
    queryFn: async ({ signal }) => {
      const [classic, multiple] = await Promise.all([
        api.get<ClassicSummary[]>(`/api/decks/${deckId}/sessions?limit=${limit}`, { signal }),
        api.get<McSession[]>(`/api/decks/${deckId}/multiple-choice/sessions?limit=${limit}`, { signal }),
      ]);
      return { classic, multiple };
    },
    enabled: signedIn && deckId > 0,
  });
}

export function useDeckWrites() {
  const { api } = useApi();
  const invalidate = useInvalidate();
  const changed = () => invalidate('decks', 'dashboard');
  return {
    create: useMutation({
      mutationFn: (body: { title: string; visibility: Visibility }) => api.post<Deck>('/api/decks', body),
      onSuccess: changed,
    }),
    update: useMutation({
      mutationFn: ({ id, ...body }: { id: number; title?: string; visibility?: Visibility }) => api.patch<Deck>(`/api/decks/${id}`, body),
      onSuccess: changed,
    }),
    remove: useMutation({ mutationFn: (id: number) => api.delete(`/api/decks/${id}`), onSuccess: changed }),
    saveCard: useMutation({
      mutationFn: ({ deckId, cardId, body }: { deckId: number; cardId: number | null; body: Record<string, unknown> }) => cardId
        ? api.patch<Card>(`/api/cards/${cardId}`, body)
        : api.post<Card>(`/api/decks/${deckId}/cards`, body),
      onSuccess: changed,
    }),
    removeCard: useMutation({ mutationFn: (id: number) => api.delete(`/api/cards/${id}`), onSuccess: changed }),
    bulkDelete: useMutation({
      mutationFn: (ids: number[]) => api.post<{ deleted: number; card_ids: number[] }>('/api/cards/bulk/delete', { card_ids: ids }),
      onSuccess: changed,
    }),
    bulkMove: useMutation({
      mutationFn: ({ ids, target }: { ids: number[]; target: number }) =>
        api.post<{ moved: number; unchanged: number; target_deck_id: number }>('/api/cards/bulk/move', { card_ids: ids, target_deck_id: target }),
      onSuccess: changed,
    }),
    importCards: useMutation({
      mutationFn: ({ deckId, importId, cards }: { deckId: number; importId: string; cards: ImportCard[] }) =>
        api.post<{ imported: number; cards: Card[] }>(`/api/decks/${deckId}/cards/import`, { import_id: importId, cards }),
      onSuccess: changed,
    }),
  };
}
