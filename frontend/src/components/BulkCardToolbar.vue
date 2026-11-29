<script setup>
import {computed, ref} from 'vue';
import {api} from '../../js/api.js';
import {showNotice} from '../services/notice.js';
import {useLifetime} from '../composables/lifecycle.js';
import {bulkDelete, bulkMove, moveMessage, plural} from '../services/bulk-cards.js';

// Selection toolbar for the deck editor. The deck page owns the selection; this runs the actions and
// reports which cards left the deck so the page can update its list without a reload.
const props = defineProps({deckId: {type: String, required: true}, selected: {type: Array, required: true}, eligible: {type: Number, required: true}});
const emit = defineEmits(['select-all', 'clear', 'exit', 'removed']);
const {active} = useLifetime();
const decks = ref(null), target = ref(''), busy = ref(false), status = ref('');
const others = computed(() => (decks.value || []).filter(deck => String(deck.id) !== props.deckId));
const count = computed(() => props.selected.length);

async function loadDecks() {
  if (decks.value) return;
  try { const list = await api('/decks'); if (active()) decks.value = list; }
  catch (failure) { if (active()) showNotice(failure.message); }
}
void loadDecks();

async function run(task, message) {
  if (busy.value || !count.value) return;
  busy.value = true;
  try {
    const result = await task();
    if (!active()) return;
    status.value = message(result);
    showNotice(status.value, true);
    emit('removed', [...props.selected]);
    target.value = '';
  } catch (failure) { if (active()) showNotice(failure.message); }
  finally { busy.value = false; }
}
const remove = () => {
  if (window.confirm(`Delete ${plural(count.value, 'card')}? Existing study sessions keep their saved copy.`))
    void run(() => bulkDelete(props.selected), result => `Deleted ${plural(result.deleted, 'card')}.`);
};
const move = () => {
  const deck = others.value.find(item => String(item.id) === target.value);
  if (deck) void run(() => bulkMove(props.selected, deck.id), result => moveMessage(result, deck.title));
};
</script>

<template>
  <div class="bulk-toolbar panel" role="toolbar" aria-label="Bulk card actions">
    <strong class="bulk-count" aria-live="polite">{{ count }} selected</strong>
    <button type="button" class="secondary small flat-button" :disabled="busy || !eligible" @click="emit('select-all')">Select all ({{ eligible }})</button>
    <button type="button" class="secondary small flat-button" :disabled="busy || !count" @click="emit('clear')">Clear</button>
    <label class="sr-only" for="bulk-move-target">Move selected cards to</label>
    <select id="bulk-move-target" v-model="target" :disabled="busy || !count || !others.length">
      <option value="">{{ others.length ? 'Move to deck…' : 'No other decks' }}</option>
      <option v-for="deck in others" :key="deck.id" :value="String(deck.id)">{{ deck.title }}</option>
    </select>
    <button type="button" class="secondary small flat-button" :disabled="busy || !count || !target" @click="move">Move</button>
    <button type="button" class="danger small flat-button" :disabled="busy || !count" @click="remove">Delete</button>
    <button type="button" class="secondary small flat-button" :disabled="busy" @click="emit('exit')">Done</button>
    <p class="sr-only" role="status">{{ status }}</p>
  </div>
</template>
