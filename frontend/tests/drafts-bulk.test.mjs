import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {clearDraft, differs, draftKey, isStale, readDraft, saveDraft} from '../src/services/drafts.js';
import {allEligible, moveMessage, toggled} from '../src/services/bulk-cards.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const memory = () => {
  const data = new Map();
  return {getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: key => data.delete(key), data};
};

test('draft keys separate accounts, decks and cards', () => {
  assert.notEqual(draftKey(1, 5), draftKey(2, 5));
  assert.notEqual(draftKey(1, 5), draftKey(1, 6));
  assert.notEqual(draftKey(1, 5), draftKey(1, 5, 9));
  assert.equal(draftKey(1, 5, null), draftKey(1, 5));
});

test('drafts round trip text only and are removed when empty or cleared', () => {
  const storage = memory(), key = draftKey(1, 5);
  assert.equal(saveDraft(storage, key, {front: 'Q', back: 'A', base: '2026-01-01T00:00:00Z', image: 'data:secret'}, 100), true);
  const stored = storage.getItem(key);
  assert.ok(!stored.includes('secret'));
  assert.deepEqual(readDraft(storage, key), {front: 'Q', back: 'A', base: '2026-01-01T00:00:00Z', savedAt: 100});
  assert.equal(saveDraft(storage, key, {front: ' ', back: ''}), false);
  assert.equal(readDraft(storage, key), null);
  saveDraft(storage, key, {front: 'Q', back: ''});
  clearDraft(storage, key);
  assert.equal(readDraft(storage, key), null);
});

test('one account never reads another account draft', () => {
  const storage = memory();
  saveDraft(storage, draftKey(1, 5), {front: 'mine', back: 'x'});
  assert.equal(readDraft(storage, draftKey(2, 5)), null);
});

test('corrupt or unavailable storage is ignored', () => {
  const storage = memory();
  storage.setItem('k', '{not json');
  assert.equal(readDraft(storage, 'k'), null);
  storage.setItem('k', JSON.stringify({front: 1, back: 'x'}));
  assert.equal(readDraft(storage, 'k'), null);
  assert.equal(readDraft(null, 'k'), null);
  assert.equal(saveDraft(null, 'k', {front: 'a', back: 'b'}), false);
  const throwing = {setItem() { throw new Error('quota'); }, removeItem() {}, getItem() { return null; }};
  assert.equal(saveDraft(throwing, 'k', {front: 'a', back: 'b'}), false);
});

test('drafts are offered only when they differ, and stale when the card changed', () => {
  assert.equal(differs({front: 'a', back: 'b'}, {front: 'a', back: 'b'}), false);
  assert.equal(differs({front: 'a', back: 'c'}, {front: 'a', back: 'b'}), true);
  assert.equal(differs(null, {front: '', back: ''}), false);
  assert.equal(isStale({base: 't1'}, 't2'), true);
  assert.equal(isStale({base: 't1'}, 't1'), false);
  assert.equal(isStale({base: null}, 't2'), false);
});

test('bulk selection helpers toggle, cap and describe results', () => {
  assert.deepEqual(toggled([1, 2], 2), [1]);
  assert.deepEqual(toggled([1], 3), [1, 3]);
  assert.equal(allEligible(Array.from({length: 200}, (_, id) => ({id}))).length, 150);
  assert.match(moveMessage({moved: 2}, 'Bio'), /Moved 2 cards to “Bio”/);
  assert.match(moveMessage({moved: 0}, 'Bio'), /already/);
});

test('deck editor wires drafts, selection mode and the confirmation before delete', () => {
  const view = read('src/views/DeckView.vue'), toolbar = read('src/components/BulkCardToolbar.vue');
  assert.match(view, /restoreDraft/);
  assert.match(view, /discardDraft/);
  assert.match(view, /clearDraft\(storage, key\(\)\)/);
  assert.match(view, /<BulkCardToolbar/);
  assert.match(toolbar, /window\.confirm\(/);
  assert.match(toolbar, /role="toolbar"/);
});
