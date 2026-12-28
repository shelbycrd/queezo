import { useMutation, useQuery } from '@tanstack/react-query';
import { keys, useApi, useInvalidate } from '../../api/hooks';
import type { Card } from '../flashcards/logic';

// ---- Types (backend: routers/profiles.py, friends.py, community.py) ---------------------------------

export type ProfileVisibility = 'public' | 'unlisted' | 'private';
export type Friendship = 'none' | 'friends' | 'outgoing' | 'incoming';
export interface Achievement {
  key: string; name: string; description: string; unlocked: boolean;
  goal?: number; scope?: 'lifetime' | 'daily'; progress?: number; unlocked_at?: string | null;
}
export interface PublicDeck { title: string; visibility: 'public'; share_token: string; card_count: number; created_at: string; updated_at: string }
export interface Profile {
  username: string; display_name: string; joined_at: string; bio: string; interest_tags: string[]; avatar: string;
  is_owner: boolean; featured_deck: PublicDeck | null; achievements: Achievement[];
  // Owner only:
  visibility?: ProfileVisibility; interests?: string[]; display_name_next_change_at?: string | null;
  avatar_changes_remaining?: number; avatar_next_change_at?: string | null; featured_deck_id?: number | null;
  // Other signed-in viewers only:
  friendship?: Friendship; online?: boolean;
}
export interface PersonResult { username: string; display_name: string; avatar: string | null }
export interface Friend extends PersonResult { online: boolean }
export interface FriendsList { friends: Friend[]; incoming: { username: string; display_name: string }[]; outgoing: { username: string; display_name: string }[] }
export interface SharedDeck {
  title: string; card_count: number; visibility: string; share_token: string; created_at: string; updated_at: string;
  cards?: Omit<Card, 'id' | 'deck_id'>[];
}
export type DeckSort = 'newest' | 'oldest' | 'alphabetical';
export type ReportReason = 'inappropriate_bio' | 'impersonation' | 'spam' | 'other';

export const AVATARS = ['dog', 'cat', 'chicken', 'duck', 'fox', 'panda', 'cow', 'hamster', 'fish', 'octopus'] as const;
export const VISIBILITY: Record<ProfileVisibility, string> = {
  public: 'Public · Anyone with the link can view your profile, and it can appear in profile search.',
  unlisted: 'Unlisted · Anyone with the link can view your profile. It stays out of profile search.',
  private: 'Private · Only you can view your profile.',
};
export const REPORT_REASONS: Record<ReportReason, string> = {
  inappropriate_bio: 'Inappropriate bio', impersonation: 'Impersonation', spam: 'Spam', other: 'Other',
};
export const BIO_LIMIT = 128;
export const INTEREST_LIMIT = 5;
export const NAME_LIMIT = 80;
export const REPORT_LIMIT = 400;
export const PASSWORD_MIN = 11;
export const PASSWORD_MAX = 1024;

// ---- Helpers ported from the website ----------------------------------------------------------------

/** frontend/src/services/achievements.js */
export function achievementProgress(item: Achievement) {
  if (item.unlocked || !Number.isFinite(item.goal) || (item.goal ?? 0) <= 0) return null;
  const goal = item.goal as number;
  const value = Math.max(0, Math.min(item.progress ?? 0, goal));
  return { value, goal, percent: Math.round((100 * value) / goal), label: `${value} of ${goal}${item.scope === 'daily' ? ' today' : ''}` };
}
export const sortedAchievements = (items: Achievement[] = []) => items.map((item, index) => ({ item, index }))
  .sort((a, b) => Number(b.item.unlocked) - Number(a.item.unlocked) || a.index - b.index).map((entry) => entry.item);

/** frontend/src/services/password-change.js */
export function passwordChangeProblem({ current, replacement, confirm }: { current: string; replacement: string; confirm: string }) {
  if (!current) return 'Enter your current password.';
  if (!replacement) return 'Enter a new password.';
  if (replacement.length < PASSWORD_MIN || replacement.length > PASSWORD_MAX) return `Passwords must contain ${PASSWORD_MIN}–${PASSWORD_MAX} characters.`;
  if (replacement !== confirm) return 'New password and confirmation do not match.';
  if (replacement === current) return 'Choose a password different from your current one.';
  return '';
}

/** frontend/src/services/home.js: online friends first, then by display name. */
export const sortFriends = <T extends { online?: boolean; display_name?: string; username: string }>(friends: T[] = []) =>
  [...friends].sort((a, b) => Number(Boolean(b.online)) - Number(Boolean(a.online))
    || String(a.display_name || a.username).localeCompare(String(b.display_name || b.username)));

/** A share token from a pasted web link (…/shared/<token>) or the bare token. */
export function shareTokenFrom(input: string) {
  const text = input.trim();
  const match = /\/shared\/([A-Za-z0-9_-]{32,64})/.exec(text) ?? /^([A-Za-z0-9_-]{32,64})$/.exec(text);
  return match ? match[1] : null;
}

/** A username from a pasted profile link (…/u/<name>) or "@name". */
export function usernameFrom(input: string) {
  const text = input.trim();
  const match = /\/u\/([^/?#\s]+)/.exec(text) ?? /^@?([A-Za-z0-9_.-]{3,32})$/.exec(text);
  return match ? decodeURIComponent(match[1]).toLowerCase() : null;
}

export const displayNameLocked = (profile: Pick<Profile, 'display_name_next_change_at'>, now = Date.now()) =>
  Boolean(profile.display_name_next_change_at && Date.parse(profile.display_name_next_change_at) > now);

export const maskedEmail = (email: string | undefined) => {
  const [first, ...rest] = email ?? '';
  return first ? first + '*'.repeat(rest.length) : '—';
};

// ---- Queries and writes -----------------------------------------------------------------------------

const profileKey = (u: number, ...rest: unknown[]) => [...keys.profile(u), ...rest];

export function useProfile(username: string | null) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: profileKey(userId, 'user', username ?? 'me'),
    queryFn: ({ signal }) => api.get<Profile>(username ? `/api/profiles/users/${encodeURIComponent(username)}` : '/api/profiles/me', { signal }),
    enabled: signedIn,
  });
}

export function useProfileDecks(username: string, q: string, sort: DeckSort, page: number) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: profileKey(userId, 'decks', username, q, sort, page),
    queryFn: ({ signal }) => api.get<{ items: PublicDeck[]; has_more: boolean }>(
      `/api/profiles/users/${encodeURIComponent(username)}/decks?q=${encodeURIComponent(q.trim())}&sort=${sort}&page=${page}`, { signal }),
    enabled: signedIn && Boolean(username),
  });
}

export function usePeopleSearch(q: string) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: profileKey(userId, 'search', q),
    queryFn: ({ signal }) => api.get<PersonResult[]>(`/api/profiles/search?q=${encodeURIComponent(q.trim())}`, { signal }),
    enabled: signedIn,
  });
}

export function useFriends() {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: profileKey(userId, 'friends'),
    queryFn: ({ signal }) => api.get<FriendsList>('/api/friends', { signal }),
    enabled: signedIn,
  });
}

export function useCommunityDecks(q: string, enabled = true) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: ['decks', userId, 'community', q],
    queryFn: ({ signal }) => api.get<SharedDeck[]>(`/api/community/decks${q.trim() ? `?q=${encodeURIComponent(q.trim())}` : ''}`, { signal }),
    enabled: signedIn && enabled,
  });
}

export function useSharedDeck(token: string) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: ['decks', userId, 'shared', token],
    queryFn: ({ signal }) => api.get<SharedDeck>(`/api/shared/decks/${encodeURIComponent(token)}`, { signal }),
    enabled: signedIn && Boolean(token),
  });
}

export function useFeaturedOptions(enabled: boolean) {
  const { api, userId, signedIn } = useApi();
  return useQuery({
    queryKey: profileKey(userId, 'featured-options'),
    queryFn: ({ signal }) => api.get<{ id: number; title: string }[]>('/api/profiles/me/featured-options', { signal }),
    enabled: signedIn && enabled,
  });
}

export function useSocialWrites() {
  const { api } = useApi();
  const invalidate = useInvalidate();
  const profileChanged = () => invalidate('profile');
  return {
    updateProfile: useMutation({ mutationFn: (body: Record<string, unknown>) => api.patch<Profile>('/api/profiles/me', body), onSuccess: profileChanged }),
    requestFriend: useMutation({ mutationFn: (username: string) => api.post('/api/friends/requests', { username }), onSuccess: profileChanged }),
    respondFriend: useMutation({
      mutationFn: ({ username, decision }: { username: string; decision: 'accept' | 'decline' }) =>
        api.post(`/api/friends/requests/${encodeURIComponent(username)}/respond`, { decision }),
      onSuccess: profileChanged,
    }),
    unfriend: useMutation({ mutationFn: (username: string) => api.delete(`/api/friends/${encodeURIComponent(username)}`), onSuccess: profileChanged }),
    report: useMutation({
      mutationFn: ({ username, reason, explanation }: { username: string; reason: ReportReason; explanation: string }) =>
        api.post(`/api/profiles/users/${encodeURIComponent(username)}/reports`, { reason, explanation }),
    }),
    copyDeck: useMutation({
      mutationFn: (token: string) => api.post<{ id: number; title: string }>(`/api/shared/decks/${encodeURIComponent(token)}/copy`),
      onSuccess: () => invalidate('decks', 'dashboard'),
    }),
    /** Creates a room by inviting one friend (POST /api/rooms), exactly as the website's "Study together". */
    inviteToRoom: useMutation({ mutationFn: (username: string) => api.post<{ id: string; code: string }>('/api/rooms', { username }) }),
    changePassword: useMutation({
      mutationFn: (body: { current_password: string; new_password: string; confirm_password: string }) =>
        api.post<{ message: string }>('/api/auth/password', body),
    }),
  };
}
