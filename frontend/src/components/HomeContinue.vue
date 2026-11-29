<script setup>
import {ref} from 'vue';
import {api} from '../../js/api.js';
import {chooseStudy} from '../services/study-dialog.js';
import {useLifetime} from '../composables/lifecycle.js';
import LoadingSkeleton from './LoadingSkeleton.vue';

// Recently studied decks. "Resume" only appears while the server reports a genuinely open session.
const {signal, active} = useLifetime();
const items = ref(null), failed = ref(false), busy = ref(null);
const MODES = {classic: 'Classic', 'multiple-choice': 'Multiple choice'};

async function load() {
  failed.value = false;
  try { const data = await api('/continue', {signal}); if (active()) items.value = data.items; }
  catch { if (active() && !signal.aborted) failed.value = true; }
}
void load();

const when = iso => new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(iso));
const progress = item => item.resume?.progress ? `${item.resume.progress.done} of ${item.resume.progress.total} cards reviewed` : '';
async function again(item) {
  if (busy.value) return;
  busy.value = item.deck_id;
  try { await chooseStudy(item.deck_id, {mode: item.mode}); } finally { busy.value = null; }
}
</script>

<template>
  <section class="panel home-continue" aria-labelledby="home-continue-heading">
    <div class="section-heading"><h2 id="home-continue-heading">Continue Studying</h2></div>
    <LoadingSkeleton v-if="!items && !failed" variant="continue" :count="2" label="Loading recent study…"/>
    <template v-else-if="failed"><p class="muted">Couldn’t load your recent study.</p><button type="button" class="secondary small flat-button" @click="load">Retry</button></template>
    <ul v-else-if="items.length" class="continue-list">
      <li v-for="item in items" :key="item.deck_id" class="continue-row">
        <div class="continue-text"><strong>{{ item.title }}</strong>
          <small>{{ MODES[item.mode] }} · {{ when(item.last_studied_at) }}<template v-if="progress(item)"> · {{ progress(item) }}</template></small></div>
        <a v-if="item.resume" class="button small" :href="item.resume.path" :aria-label="'Resume ' + item.title">Resume</a>
        <button v-else type="button" class="secondary small" :disabled="busy === item.deck_id" :aria-label="'Study ' + item.title + ' again'" @click="again(item)">Study Again</button>
      </li>
    </ul>
    <p v-else class="muted">Decks you study will show up here so you can pick up where you left off.</p>
  </section>
</template>
