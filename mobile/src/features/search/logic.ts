// Ports of frontend/src/services/global-search.js and recent-visits.js. Keep them in step.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect } from 'react';
import { useApi } from '../../api/hooks';

export type SearchTab = 'all' | 'public' | 'mine' | 'users';
export const SEARCH_TABS: { value: SearchTab; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'public', label: 'Public Decks' }, { value: 'mine', label: 'My Decks' }, { value: 'users', label: 'Users' },
];
export const MAX_QUERY = 80;
export const MAX_RECENT = 10;
export const VISIT_REF = /^(?:deck:\d{1,12}|shared:[A-Za-z0-9_-]{32,64}|user:[A-Za-z0-9_]{3,32})$/;

export interface SearchItem {
  kind: 'deck' | 'user'; scope?: 'public' | 'mine'; title?: string; card_count?: number; visibility?: string;
  id?: number; path: string; ref: string; owner?: { username: string; display_name: string; avatar: string | null } | null;
  username?: string; display_name?: string; avatar?: string | null;
}
export interface SearchPage { items: SearchItem[]; has_more: boolean }
export interface SearchResult { query: string; type: SearchTab; page: number; public_decks: SearchPage; my_decks: SearchPage; users: SearchPage }

export const normalizeQuery = (value: unknown) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_QUERY);
export const searchRequestPath = (query: string, tab: SearchTab, page: number) =>
  `/api/search?q=${encodeURIComponent(normalizeQuery(query))}&type=${tab}&page=${Math.min(1000, Math.max(1, Math.trunc(page) || 1))}`;
export const recentRequestPath = (refs: string[]) => `/api/search/recent?${refs.map((ref) => `ref=${encodeURIComponent(ref)}`).join('&')}`;

/** Website paths (`/deck/12`, `/shared/<token>`, `/u/<name>`) mapped to app routes. */
export function appPath(path: string): string | null {
  const deck = /^\/deck\/(\d{1,12})$/.exec(path);
  if (deck) return `/deck/${deck[1]}`;
  const shared = /^\/shared\/([A-Za-z0-9_-]{32,64})$/.exec(path);
  if (shared) return `/shared/${shared[1]}`;
  const user = /^\/u\/([A-Za-z0-9_]{3,32})$/.exec(path);
  if (user) return `/user/${user[1]}`;
  return null;
}

const keyFor = (userId: number) => `queezo:recent-visits:${userId}`;

export function parseRecents(raw: string | null) {
  try {
    const parsed = JSON.parse(raw ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((value) => typeof value === 'string' && VISIT_REF.test(value)).slice(0, MAX_RECENT) as string[] : [];
  } catch { return []; }
}

export const nextRecents = (current: string[], ref: string) =>
  VISIT_REF.test(ref) ? [ref, ...current.filter((value) => value !== ref)].slice(0, MAX_RECENT) : current;

export async function readRecents(userId: number) {
  try { return parseRecents(await AsyncStorage.getItem(keyFor(userId))); } catch { return []; }
}
export async function recordVisit(userId: number, ref: string) {
  const next = nextRecents(await readRecents(userId), ref);
  try { await AsyncStorage.setItem(keyFor(userId), JSON.stringify(next)); } catch { /* Storage unavailable. */ }
  return next;
}
export async function clearRecents(userId: number) {
  try { await AsyncStorage.removeItem(keyFor(userId)); } catch { /* Ignore. */ }
}

/** Record that a deck, shared deck or profile was opened (only opaque references are stored). */
export function useRecordVisit(ref: string | null) {
  const { userId, signedIn } = useApi();
  useEffect(() => { if (signedIn && ref) void recordVisit(userId, ref); }, [ref, signedIn, userId]);
}
