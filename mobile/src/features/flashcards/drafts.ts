import AsyncStorage from '@react-native-async-storage/async-storage';

// Port of frontend/src/services/drafts.js: local, per-account card drafts. Text only; nothing is sent
// to the server, and photos are re-chosen after a restore.
const PREFIX = 'queezo:card-draft:v1:';
const LIMIT = 10000;

export interface Draft { front: string; back: string; base: string | null; savedAt: number }

export const draftKey = (accountId: number, deckId: number, cardId: number | null = null) => `${PREFIX}${accountId}:${deckId}:${cardId ?? 'new'}`;
const text = (value: unknown) => (typeof value === 'string' ? value.slice(0, LIMIT) : '');

export async function saveDraft(key: string, { front, back, base = null }: { front: string; back: string; base?: string | null }, now = Date.now()) {
  try {
    if (!text(front).trim() && !text(back).trim()) { await AsyncStorage.removeItem(key); return false; }
    await AsyncStorage.setItem(key, JSON.stringify({ front: text(front), back: text(back), base, savedAt: now }));
    return true;
  } catch { return false; }
}

export function parseDraft(raw: string | null): Draft | null {
  try {
    const value = JSON.parse(raw ?? 'null');
    if (!value || typeof value !== 'object' || typeof value.front !== 'string' || typeof value.back !== 'string') return null;
    return {
      front: text(value.front), back: text(value.back), base: typeof value.base === 'string' ? value.base : null,
      savedAt: Number.isFinite(value.savedAt) ? value.savedAt : 0,
    };
  } catch { return null; }
}

export async function readDraft(key: string) {
  try { return parseDraft(await AsyncStorage.getItem(key)); } catch { return null; }
}

export async function clearDraft(key: string) {
  try { await AsyncStorage.removeItem(key); } catch { /* Storage unavailable: nothing to clear. */ }
}

/** Worth offering only when it differs from what the form already holds. */
export const differs = (draft: Draft | null, current: { front?: string; back?: string }) =>
  Boolean(draft) && (draft!.front !== (current.front ?? '') || draft!.back !== (current.back ?? ''));

/** Stale: the card on the server changed after the draft began. */
export const isStale = (draft: Draft | null, serverUpdatedAt?: string | null) =>
  Boolean(draft?.base && serverUpdatedAt && draft.base !== serverUpdatedAt);
