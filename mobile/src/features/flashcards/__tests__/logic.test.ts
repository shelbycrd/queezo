// Mirrors frontend/tests/card-import.test.mjs, study-options.test.mjs and the DecksView sort rules.
import type { Deck } from '../../../api/types';
import {
  MAX_IMPORT_BYTES, SAMPLE_IMPORT, allEligible, cardBlocks, describeImportError, durationText, filterCards, imageMime,
  matchesDeck, moveMessage, parseCardImport, photoDataUrl, safeImageUrl, sortDecks, validateTiming, type Card,
} from '../logic';
import { differs, isStale, parseDraft } from '../drafts';

const json = (value: unknown) => JSON.stringify(value);
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

test('the documented sample imports as written, trimmed and in order', () => {
  const { cards, errors } = parseCardImport(SAMPLE_IMPORT);
  expect(errors).toEqual([]);
  expect(cards.map((card) => card.front)).toEqual(['What does CPU stand for?', 'What does RAM stand for?']);
  expect(parseCardImport(json({ cards: [{ front: '  Q  ', back: '\nA ' }] })).cards).toEqual([{ front: 'Q', back: 'A' }]);
});

test('syntax and structure problems get specific messages', () => {
  const first = (text: string) => parseCardImport(text).errors[0];
  expect(first('')).toMatch(/Paste JSON/);
  expect(first('{"cards": [}')).toMatch(/not valid JSON/);
  expect(first('[]')).toMatch(/object with a "cards" list/);
  expect(first(json({ cards: [], title: 'x' }))).toMatch(/Unsupported field "title"/);
  expect(first(json({ cards: 'nope' }))).toMatch(/must be a list/);
  expect(first(json({ cards: [] }))).toMatch(/is empty/);
});

test('each card needs non-empty text front and back with no extra fields', () => {
  const { cards, errors } = parseCardImport(json({ cards: [
    { front: 'Q', back: 'A' }, { front: '', back: 'A' }, { front: 'Q' }, { front: 1, back: 'A' },
    { front: 'Q', back: 'A', image: 'x' }, 'card', { front: 'x'.repeat(251), back: 'A' },
  ] }));
  expect(cards).toEqual([]);
  expect(errors).toEqual([
    'Card 2 has an empty question (front).', 'Card 3 needs a text answer (back).', 'Card 4 needs a text question (front).',
    'Card 5 has unsupported field "image". Only "front" and "back" are allowed.', 'Card 6 must be an object with "front" and "back".',
    'Card 7 question (front) is longer than 250 characters.',
  ]);
  expect(parseCardImport(json({ cards: [{ front: '😀'.repeat(250), back: 'A' }] })).errors).toHaveLength(0);
});

test('deck capacity and file size are enforced before sending', () => {
  const three = json({ cards: [1, 2, 3].map((n) => ({ front: `Q${n}`, back: 'A' })) });
  expect(parseCardImport(three, 2).errors[0]).toMatch(/room for 2 more flashcards, but the JSON has 3/);
  expect(parseCardImport(three, 0).errors[0]).toMatch(/already has 150/);
  expect(parseCardImport(three, 3).cards).toHaveLength(3);
  expect(parseCardImport(' '.repeat(MAX_IMPORT_BYTES) + '{}').errors[0]).toMatch(/larger than 512 KB/);
  expect(describeImportError('body.cards.1.front: Value error, URL links are not allowed in deck titles, questions, or answers.'))
    .toBe('Card 2 question (front): URL links are not allowed in deck titles, questions, or answers.');
});

test('study timing validates bounded durations and converts deck minutes to seconds', () => {
  expect(validateTiming('unlimited', 'question', '')).toEqual({ mode: 'unlimited' });
  expect(validateTiming('timed', 'question', '30')).toEqual({ mode: 'timed', scope: 'question', seconds: 30 });
  expect(validateTiming('timed', 'deck', 180)).toEqual({ mode: 'timed', scope: 'deck', seconds: 10800 });
  for (const [scope, amount] of [['question', '3601'], ['deck', '181'], ['question', '0'], ['question', '1.5'], ['deck', '']] as const) {
    expect(() => validateTiming('timed', scope, amount)).toThrow(/whole number/);
  }
});

test('decks sort and filter like the website deck list', () => {
  const deck = (id: number, title: string, card_count: number, created_at: string) => ({ id, title, card_count, created_at, visibility: 'private', share_token: null, updated_at: created_at }) as Deck;
  const decks = [deck(1, 'Biology', 3, '2026-01-01'), deck(2, 'algebra', 9, '2026-03-01'), deck(3, 'Chemistry', 9, '2026-02-01')];
  expect(sortDecks(decks, 'new').map((item) => item.id)).toEqual([2, 3, 1]);
  expect(sortDecks(decks, 'old').map((item) => item.id)).toEqual([1, 3, 2]);
  expect(sortDecks(decks, 'cards').map((item) => item.id)).toEqual([2, 3, 1]);
  expect(sortDecks(decks, 'name').map((item) => item.title)).toEqual(['algebra', 'Biology', 'Chemistry']);
  expect(decks.filter((item) => matchesDeck(item, ' BIO ')).map((item) => item.id)).toEqual([1]);
});

test('card search covers both sides; select-all and move messages match the website', () => {
  const card = (id: number, front: string, back: string) => ({ id, front, back }) as Card;
  const cards = [card(1, 'Cell', 'Mitochondria'), card(2, 'DNA', 'Helix'), card(3, 'RNA', 'Single strand')];
  expect(filterCards(cards, 'mito').map((item) => item.id)).toEqual([1]);
  expect(filterCards(cards, '').map((item) => item.id)).toEqual([3, 2, 1]);
  expect(filterCards(cards, '', 'asc').map((item) => item.id)).toEqual([1, 2, 3]);
  expect(allEligible(Array.from({ length: 200 }, (_, index) => card(index + 1, 'q', 'a')))).toHaveLength(150);
  expect(moveMessage({ moved: 0 }, 'Bio')).toBe('Those cards are already in that deck.');
  expect(moveMessage({ moved: 2 }, 'Bio')).toBe('Moved 2 cards to “Bio”.');
  expect(durationText(252)).toBe('4m 12s');
});

test('card photos are typed from their bytes and bounded to 1.5 MB', () => {
  expect(imageMime(PNG_1X1)).toBe('png');
  expect(imageMime('/9j/4AAQSkZJRg')).toBe('jpeg');
  expect(imageMime('R0lGODlh')).toBeNull(); // GIF is not accepted
  expect(photoDataUrl(PNG_1X1, 1, 1)).toBe(`data:image/png;base64,${PNG_1X1}`);
  expect(() => photoDataUrl('/9j/' + 'A'.repeat(2_200_000))).toThrow(/smaller than 1.5 MB/);
  expect(() => photoDataUrl(PNG_1X1, 5000, 4000)).toThrow(/16 megapixels/);
  expect(safeImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
  expect(safeImageUrl(`data:image/png;base64,${PNG_1X1}`)).toBeTruthy();
});

test('card text keeps paragraphs, bullets and numbered lists', () => {
  expect(cardBlocks('Intro\nline two\n\n- one\n- two\n1. first')).toEqual([
    { kind: 'p', lines: ['Intro', 'line two'] }, { kind: 'ul', lines: ['one', 'two'] }, { kind: 'ol', lines: ['first'] },
  ]);
});

test('drafts are offered only when they differ, and flagged stale after a server edit', () => {
  const draft = parseDraft(json({ front: 'Q', back: 'A', base: '2026-01-01T00:00:00Z', savedAt: 5 }));
  expect(differs(draft, { front: 'Q', back: 'A' })).toBe(false);
  expect(differs(draft, { front: 'Q', back: '' })).toBe(true);
  expect(isStale(draft, '2026-02-01T00:00:00Z')).toBe(true);
  expect(isStale(draft, '2026-01-01T00:00:00Z')).toBe(false);
  expect(parseDraft('not json')).toBeNull();
});
