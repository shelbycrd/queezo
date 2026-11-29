import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createTarget, globalShortcut, optionShortcut} from '../src/services/shortcuts.js';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const press = (key, extra = {}) => ({key, target: {closest: () => null}, ...extra});
const typing = key => ({key, target: {closest: () => ({})}});

test('global shortcuts are ignored while typing, in dialogs, with modifiers and on repeat', () => {
  assert.equal(globalShortcut(press('?')), 'help');
  assert.equal(globalShortcut(press('/')), 'search');
  assert.equal(globalShortcut(press('n')), 'new');
  assert.equal(globalShortcut(typing('n')), null);
  assert.equal(globalShortcut(press('n'), {dialogOpen: true}), null);
  assert.equal(globalShortcut(press('n', {ctrlKey: true})), null);
  assert.equal(globalShortcut(press('n', {metaKey: true})), null);
  assert.equal(globalShortcut(press('n', {repeat: true})), null);
  assert.equal(globalShortcut(press('n', {isComposing: true})), null);
});

test('while studying only the help key is page-level', () => {
  assert.equal(globalShortcut(press('?'), {studying: true}), 'help');
  assert.equal(globalShortcut(press('/'), {studying: true}), null);
  assert.equal(globalShortcut(press('n'), {studying: true}), null);
});

test('option keys map 1-4 to A-D and respect typing and dialogs', () => {
  assert.equal(optionShortcut(press('1')), 0);
  assert.equal(optionShortcut(press('4')), 3);
  assert.equal(optionShortcut(press('5')), -1);
  assert.equal(optionShortcut(typing('2')), -1);
  assert.equal(optionShortcut(press('2'), {dialogOpen: true}), -1);
});

test('create targets are chosen from page markers', () => {
  const hidden = {disabled: false, closest: () => ({}), getClientRects: () => [1]};
  const shown = {disabled: false, closest: () => null, getClientRects: () => [1]};
  assert.equal(createTarget({querySelectorAll: () => [hidden, shown]}), shown);
});

test('shortcut markers are wired into their pages', () => {
  for (const file of ['src/views/DeckView.vue', 'src/views/DecksView.vue', 'src/views/ScheduleView.vue', 'src/views/DeadlinesView.vue']) assert.ok(read(file).includes('data-shortcut-new'), file);
  assert.match(read('src/App.vue'), /globalShortcut\(event/);
  assert.match(read('src/components/GlobalSearch.vue'), /watch\(searchFocusRequest/);
});
