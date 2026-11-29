import {api} from '../../js/api.js';

// Bulk card actions. The server validates ownership, the 150-card limit and runs each action in one transaction.
export const MAX_SELECTION = 150;

export const bulkDelete = ids => api('/cards/bulk/delete', {method: 'POST', body: {card_ids: ids}});
export const bulkMove = (ids, targetDeckId) => api('/cards/bulk/move', {method: 'POST', body: {card_ids: ids, target_deck_id: targetDeckId}});

export const plural = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;

export function toggled(selected, id) {
  return selected.includes(id) ? selected.filter(item => item !== id) : [...selected, id];
}

// Select-all covers every card matching the current search (not only this page), capped at the request limit.
export function allEligible(cards) {
  return cards.slice(0, MAX_SELECTION).map(card => card.id);
}

export function moveMessage(result, title) {
  if (!result.moved) return 'Those cards are already in that deck.';
  return `Moved ${plural(result.moved, 'card')} to “${title}”.`;
}
