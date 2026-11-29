// Local, per-account card drafts. Browser storage only: nothing is sent to the server, and only the
// question and answer text is kept (photos are large and are re-chosen after a restore).
const PREFIX = 'queezo:card-draft:v1:';
const LIMIT = 10000;

export function draftKey(accountId, deckId, cardId = null) {
  return `${PREFIX}${accountId}:${deckId}:${cardId ?? 'new'}`;
}

export function browserStorage() {
  try { return window.localStorage; } catch { return null; }
}

const text = value => (typeof value === 'string' ? value.slice(0, LIMIT) : '');

// `base` is the card's server updated_at when the draft started (null for a new card), used to spot stale drafts.
export function saveDraft(storage, key, {front, back, base = null}, now = Date.now()) {
  if (!storage) return false;
  try {
    if (!text(front).trim() && !text(back).trim()) { storage.removeItem(key); return false; }
    storage.setItem(key, JSON.stringify({front: text(front), back: text(back), base, savedAt: now}));
    return true;
  } catch { return false; }
}

export function readDraft(storage, key) {
  if (!storage) return null;
  try {
    const value = JSON.parse(storage.getItem(key));
    if (!value || typeof value !== 'object' || typeof value.front !== 'string' || typeof value.back !== 'string') return null;
    return {front: text(value.front), back: text(value.back), base: typeof value.base === 'string' ? value.base : null,
      savedAt: Number.isFinite(value.savedAt) ? value.savedAt : 0};
  } catch { return null; }
}

export function clearDraft(storage, key) {
  try { storage?.removeItem(key); } catch { /* storage unavailable: nothing to clear */ }
}

// A draft is worth offering only when it differs from what the form already holds.
export function differs(draft, current) {
  return Boolean(draft) && (draft.front !== (current.front ?? '') || draft.back !== (current.back ?? ''));
}

// Stale: the card on the server changed after the draft began.
export function isStale(draft, serverUpdatedAt) {
  return Boolean(draft?.base && serverUpdatedAt && draft.base !== serverUpdatedAt);
}
