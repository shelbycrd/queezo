// Client-side rules for decks and cards, ported from the website (DecksView, DeckView,
// services/card-import.js, services/bulk-cards.js, js/study-options.js). The server repeats every check.

import type { Deck } from '../../api/types';

export type Visibility = 'private' | 'unlisted' | 'public';
export interface Card {
  id: number; deck_id: number; card_type: 'two_sided'; front: string; back: string;
  front_image?: string; back_image?: string; created_at: string; updated_at: string;
}

export const DECK_TITLE_LIMIT = 120;
export const CARD_TEXT_LIMIT = 250; // The website's editor limit; the API accepts longer legacy text.
export const DECK_CARD_LIMIT = 150;
export const MAX_DECKS = 100;
export const MAX_SELECTION = 150;
export const MAX_IMPORT_BYTES = 512 * 1024;
export const MAX_IMAGE_BYTES = 1_572_864; // 1.5 MiB per side, as decoded bytes.
export const CARD_PAGE_SIZE = 20;

export const VISIBILITY: Record<Visibility, { label: string; hint: string }> = {
  private: { label: 'Private', hint: 'Only you can see this deck.' },
  unlisted: { label: 'Unlisted', hint: 'Anyone with the link can study it.' },
  public: { label: 'Public', hint: 'Listed in Explore Public Decks.' },
};

export type DeckSort = 'new' | 'old' | 'name' | 'cards';
export const DECK_SORTS: { value: DeckSort; label: string }[] = [
  { value: 'new', label: 'Newest first' }, { value: 'old', label: 'Oldest first' },
  { value: 'name', label: 'Title A–Z' }, { value: 'cards', label: 'Most cards' },
];

export function sortDecks(decks: Deck[], sort: DeckSort): Deck[] {
  return [...decks].sort((a, b) =>
    sort === 'name' ? a.title.localeCompare(b.title)
      : sort === 'cards' ? b.card_count - a.card_count || b.created_at.localeCompare(a.created_at) || b.id - a.id
        : (sort === 'old' ? 1 : -1) * (a.created_at.localeCompare(b.created_at) || a.id - b.id));
}

export const matchesDeck = (deck: Deck, query: string) => deck.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());

/** Cards matching the search, newest first by default (the website's "desc" order). */
export function filterCards(cards: Card[], query: string, order: 'desc' | 'asc' = 'desc') {
  const need = query.trim().toLocaleLowerCase();
  return cards.filter((card) => `${card.front} ${card.back}`.toLocaleLowerCase().includes(need))
    .sort((a, b) => (order === 'desc' ? -1 : 1) * (a.id - b.id));
}

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function toggled<T>(selected: T[], id: T): T[] {
  return selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id];
}

/** Select-all covers every card matching the search, capped at the request limit. */
export const allEligible = (cards: Card[]) => cards.slice(0, MAX_SELECTION).map((card) => card.id);

export function moveMessage(result: { moved: number }, title: string) {
  if (!result.moved) return 'Those cards are already in that deck.';
  return `Moved ${plural(result.moved, 'card')} to “${title}”.`;
}

// ---- JSON import ---------------------------------------------------------------------------------

export const SAMPLE_IMPORT = JSON.stringify({
  cards: [
    { front: 'What does CPU stand for?', back: 'Central Processing Unit' },
    { front: 'What does RAM stand for?', back: 'Random Access Memory' },
  ],
}, null, 2);

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const sideName = { front: 'question (front)', back: 'answer (back)' } as const;
const quote = (key: string) => JSON.stringify(String(key).slice(0, 40));

export function byteLength(text: string) {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export interface ImportCard { front: string; back: string }

/** Returns `{cards, errors}`; `cards` is empty whenever errors exist. */
export function parseCardImport(text: string, room = DECK_CARD_LIMIT): { cards: ImportCard[]; errors: string[] } {
  const fail = (...errors: string[]) => ({ cards: [], errors });
  if (!text || !text.trim()) return fail('Paste JSON or choose a .json file to import.');
  if (byteLength(text) > MAX_IMPORT_BYTES) return fail('This JSON is larger than 512 KB. Split it into smaller imports.');
  let data: unknown;
  try { data = JSON.parse(text); } catch (error) {
    return fail('This is not valid JSON. ' + String((error as Error).message || '').replace(/^JSON\.parse: /, ''));
  }
  if (!isPlainObject(data)) return fail('The JSON must be an object with a "cards" list, like the JSON Format example.');
  const extra = Object.keys(data).filter((key) => key !== 'cards');
  if (extra.length) return fail(`Unsupported field ${quote(extra[0])}. Only "cards" is allowed at the top level.`);
  if (!Array.isArray(data.cards)) return fail('"cards" must be a list of flashcards.');
  if (!data.cards.length) return fail('"cards" is empty. Add at least one flashcard.');

  const errors: string[] = [];
  const cards: ImportCard[] = [];
  data.cards.forEach((item: unknown, index: number) => {
    const label = `Card ${index + 1}`;
    if (!isPlainObject(item)) { errors.push(`${label} must be an object with "front" and "back".`); return; }
    const unknown = Object.keys(item).filter((key) => key !== 'front' && key !== 'back');
    if (unknown.length) errors.push(`${label} has unsupported field ${quote(unknown[0])}. Only "front" and "back" are allowed.`);
    const card: Partial<ImportCard> = {};
    for (const side of ['front', 'back'] as const) {
      const value = item[side];
      if (typeof value !== 'string') errors.push(`${label} needs a text ${sideName[side]}.`);
      else if (!value.trim()) errors.push(`${label} has an empty ${sideName[side]}.`);
      else if (Array.from(value.trim()).length > CARD_TEXT_LIMIT) errors.push(`${label} ${sideName[side]} is longer than ${CARD_TEXT_LIMIT} characters.`);
      else card[side] = value.trim();
    }
    if (card.front && card.back) cards.push(card as ImportCard);
  });
  if (data.cards.length > room) {
    errors.unshift(room > 0
      ? `This deck has room for ${room} more flashcard${room === 1 ? '' : 's'}, but the JSON has ${data.cards.length}.`
      : 'This deck already has 150 flashcards.');
  }
  return errors.length ? { cards: [], errors } : { cards, errors };
}

/** Turn server paths like "body.cards.2.front: Value error, ..." into card-numbered messages. */
export function describeImportError(message: string) {
  return String(message || 'The import could not be saved.')
    .replace(/body\.cards\.(\d+)\.(front|back): (?:Value error, )?/g,
      (_, index, side: 'front' | 'back') => `Card ${Number(index) + 1} ${sideName[side]}: `)
    .replace(/body\.cards\.(\d+): /g, (_, index) => `Card ${Number(index) + 1}: `);
}

/** RFC 4122 v4, from Math.random: the import ID only has to be unique per attempt, not secret. */
export function randomId() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const value = (Math.random() * 16) | 0;
    return (char === 'x' ? value : (value & 0x3) | 0x8).toString(16);
  });
}

// ---- Card photos ---------------------------------------------------------------------------------

/** Mime type from the first bytes of base64 data. The server re-validates the full content. */
export function imageMime(base64: string): 'png' | 'jpeg' | 'webp' | null {
  if (base64.startsWith('iVBORw0KGgo')) return 'png';
  if (base64.startsWith('/9j/')) return 'jpeg';
  if (base64.startsWith('UklGR') && base64.slice(8, 16).startsWith('V0VCU')) return 'webp';
  return null;
}

export const decodedSize = (base64: string) => Math.floor((base64.length * 3) / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);

export function photoDataUrl(base64: string, width?: number, height?: number): string {
  const mime = imageMime(base64);
  if (!mime) throw new Error('Choose a PNG, JPG, or WebP photo.');
  if (decodedSize(base64) > MAX_IMAGE_BYTES) throw new Error('Choose a photo smaller than 1.5 MB.');
  if (width && height && width * height > 16_000_000) throw new Error('Choose a photo no larger than 16 megapixels.');
  return `data:image/${mime};base64,${base64}`;
}

export const safeImageUrl = (value: unknown): string | null =>
  typeof value === 'string' && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : null;

// ---- Study options -------------------------------------------------------------------------------

export type StudyMode = 'classic' | 'multiple-choice';
export type Timing = { mode: 'unlimited' } | { mode: 'timed'; scope: 'question' | 'deck'; seconds: number };

/** Question limits are seconds (1–3600); deck limits are minutes (1–180). */
export function validateTiming(mode: 'unlimited' | 'timed', scope: 'question' | 'deck', amount: string | number): Timing {
  if (mode === 'unlimited') return { mode: 'unlimited' };
  const value = Number(amount);
  if (!['number', 'string'].includes(typeof amount) || String(amount).trim() === '' || !Number.isInteger(value) ||
      value < 1 || value > (scope === 'question' ? 3600 : 180)) {
    throw new Error('Choose a whole number within the time limit.');
  }
  return { mode, scope, seconds: value * (scope === 'deck' ? 60 : 1) };
}

/** Matches the website: "4m 12s". */
export const durationText = (seconds: number) => `${Math.floor(seconds / 60)}m ${seconds % 60}s`;

// ---- Card text -----------------------------------------------------------------------------------

export type CardBlock = { kind: 'p'; lines: string[] } | { kind: 'ul' | 'ol'; lines: string[] };

/** Same blocks as the website's renderText: paragraphs, "- " bullets and "1. " numbered lines. */
export function cardBlocks(value: string): CardBlock[] {
  const blocks: CardBlock[] = [];
  let group: string[] = [];
  let kind: CardBlock['kind'] | '' = '';
  const flush = () => {
    if (group.length && kind) blocks.push({ kind, lines: group });
    group = [];
  };
  for (const line of String(value ?? '').split(/\r?\n/)) {
    if (!line.trim()) { flush(); kind = ''; continue; }
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.+)$/);
    const nextKind = bullet ? 'ul' : numbered ? 'ol' : 'p';
    if (nextKind !== kind) flush();
    kind = nextKind;
    group.push(bullet?.[1] || numbered?.[1] || line);
  }
  flush();
  return blocks;
}
