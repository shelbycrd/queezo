<script setup>
import {computed, ref} from 'vue';
import {useLifetime, useEvent} from '../composables/lifecycle.js';
import {useNow} from '../composables/clock.js';
import {listDeadlines} from '../services/deadline-api.js';
import {dateLabel, upcomingDeadlines, urgency, URGENCY_LABELS} from '../services/deadlines.js';
import {timeFormat} from '../services/schedule-store.js';
import {formatTime, fromApiTime} from '../services/schedule.js';
import LoadingSkeleton from './LoadingSkeleton.vue';

const {active, signal} = useLifetime();
const now = useNow();
const items = ref(null), error = ref('');
const upcoming = computed(() => upcomingDeadlines(items.value ?? []));
let loading = false;
async function refresh() {
  if (loading) return;
  loading = true;
  error.value = '';
  try {
    const result = await listDeadlines({status:'active'}, {limit:4}, signal);
    if (active()) items.value = result.items;
  } catch (failure) {
    if (active()) error.value = failure.message;
  } finally {
    loading = false;
  }
}
void refresh();
useEvent(document, 'visibilitychange', () => { if (!document.hidden) void refresh(); });
</script>

<template>
  <section class="panel home-deadlines" aria-labelledby="home-deadlines-title">
    <div class="section-heading deadline-section-heading">
      <h2 id="home-deadlines-title">Upcoming Deadlines</h2>
      <a href="/deadlines" aria-label="View all deadlines">View All</a>
    </div>
    <p v-if="error" class="inline-error" role="alert">{{ error }} <button type="button" class="secondary small flat-button" @click="refresh">Retry</button></p>
    <LoadingSkeleton v-else-if="!items" variant="home-deadline-rows" :count="4" label="Loading upcoming deadlines."/>
    <ul v-else-if="upcoming.length" class="home-deadline-list">
      <li v-for="item in upcoming" :key="item.id" class="home-deadline-item"
        :class="[item.subject && 'tone-' + item.subject.color, 'deadline-' + urgency(item, now)]">
        <div><a :href="'/deadlines?deadline=' + item.id">{{ item.title }}</a>
          <small v-if="item.subject">{{ item.subject.name }}</small></div>
        <div><time :datetime="item.due_at">{{ dateLabel(item.due_date) }} · {{ formatTime(fromApiTime(item.due_time), timeFormat) }}</time>
          <small v-if="urgency(item, now) !== 'upcoming'" class="deadline-urgency">{{ URGENCY_LABELS[urgency(item, now)] }}</small></div>
      </li>
    </ul>
    <p v-else class="deadline-message">No upcoming deadlines.</p>
  </section>
</template>
