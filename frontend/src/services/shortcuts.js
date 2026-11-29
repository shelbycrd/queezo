import {ref} from 'vue';

// One place that decides which page-level key does what. Study views keep their own answer keys
// (Enter, 1-3, see js/card-content.js); this handler never fires on them.
export const shortcutsOpen = ref(false);
export const searchFocusRequest = ref(0);

export const SHORTCUT_GROUPS = [
  {title: 'Anywhere', rows: [['?', 'Show this list'], ['/', 'Search decks and people'], ['N', 'Create something on this page'], ['Esc', 'Close a dialog, menu or search']]},
  {title: 'Flashcard study', rows: [['Enter', 'Reveal the answer'], ['1', 'Rate Hard'], ['2', 'Rate Normal'], ['3', 'Rate Easy']]},
  {title: 'Multiple-choice study', rows: [['1–4', 'Choose answer A–D'], ['Tab', 'Move between answers']]},
];

const TYPING = 'input,textarea,select,[contenteditable],[contenteditable=""],[role="textbox"],[role="combobox"],[role="searchbox"]';

export function isTyping(target) {
  return Boolean(target?.closest?.(TYPING));
}

// Which page-level command (if any) a key press means. `context` = {dialogOpen, studying}.
export function globalShortcut(event, context = {}) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return null;
  if (isTyping(event.target) || context.dialogOpen) return null;
  if (event.key === '?') return 'help';
  if (context.studying) return null;
  if (event.key === '/') return 'search';
  if (event.key.toLowerCase() === 'n' && !event.shiftKey) return 'new';
  return null;
}

// Multiple-choice answer keys: 1-4 choose option A-D (zero-based index), -1 for anything else.
export function optionShortcut(event, context = {}) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey) return -1;
  if (isTyping(event.target) || context.dialogOpen) return -1;
  return ['1', '2', '3', '4'].indexOf(event.key);
}

// The element a page marks as its "create" target: a button is clicked, a form or field is focused.
export function createTarget(root) {
  return [...root.querySelectorAll('[data-shortcut-new]')].find(element => !element.disabled && !element.closest('[hidden]') && element.getClientRects().length) || null;
}

export function runCreate(element) {
  if (element.matches('button,a')) { element.click(); return; }
  (element.matches('input,textarea,select') ? element : element.querySelector('textarea:not(:disabled),input:not(:disabled)'))?.focus();
}
