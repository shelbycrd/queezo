<script setup>
import {computed, ref, shallowRef, watch} from 'vue';
import {useEvent} from '../composables/lifecycle.js';
import {useNow} from '../composables/clock.js';
import {deadlineChanges, listDeadlines} from '../services/deadline-api.js';
import {dateLabel, localDateKey, monthDays, monthLabel, shiftMonth, upcomingDeadlines, urgency, URGENCY_LABELS} from '../services/deadlines.js';
import {timeFormat} from '../services/schedule-store.js';
import {formatTime, fromApiTime} from '../services/schedule.js';
import LoadingSkeleton from './LoadingSkeleton.vue';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PAGE_SIZE = 4;
const ACTIVE = {status:'active'};
const EMPTY = {items:[], has_more:false};

const now = useNow();
const today = computed(() => localDateKey(now.value));
const browsedMonth = ref(null), selectedDay = ref(''), page = ref(0);
const month = computed(() => browsedMonth.value ?? (selectedDay.value || today.value).slice(0, 7));
const calendar = computed(() => monthDays(month.value));
const monthName = computed(() => monthLabel(month.value));
const previousMonth = computed(() => shiftMonth(month.value, -1));
const nextMonth = computed(() => shiftMonth(month.value, 1));

const revision = ref(0), retryUpcoming = ref(0), retryMonth = ref(0), retryDay = ref(0);
const upcoming = shallowRef(null), monthSummary = shallowRef(null), dayResult = shallowRef(null);
const upcomingError = ref(''), monthError = ref(''), dayError = ref('');
const calendarReady = ref(false);
const refreshing = [revision, deadlineChanges];
const monthCache = new Map();

useEvent(document, 'visibilitychange', () => { if (!document.hidden) revision.value++; });
watch(refreshing, () => monthCache.clear(), {flush:'sync'});

watch([...refreshing, retryUpcoming], async (_, __, onCleanup) => {
  const call = new AbortController();
  onCleanup(() => call.abort());
  upcomingError.value = '';
  try {
    const result = await listDeadlines(ACTIVE, {limit:PAGE_SIZE}, call.signal);
    if (!call.signal.aborted) upcoming.value = result;
  } catch (failure) {
    if (!call.signal.aborted) upcomingError.value = failure.message;
  }
}, {immediate:true});

watch([month, ...refreshing, retryMonth], async ([key], _, onCleanup) => {
  const call = new AbortController();
  onCleanup(() => call.abort());
  monthError.value = '';
  monthSummary.value = monthCache.get(key) ?? null;
  if (monthSummary.value) return;
  try {
    const {from, to} = calendar.value;
    const result = await listDeadlines(ACTIVE, {calendar:true, due_from:from, due_to:to}, call.signal);
    if (call.signal.aborted) return;
    const summary = new Map(result.days.map(day => [day.date, day]));
    monthCache.set(key, summary);
    monthSummary.value = summary;
  } catch (failure) {
    if (!call.signal.aborted) monthError.value = failure.message;
  } finally {
    if (!call.signal.aborted) calendarReady.value = true;
  }
}, {immediate:true});

function deadlineCount(day) {
  return monthSummary.value?.get(day)?.count ?? 0;
}

const selectedCount = computed(() => monthSummary.value && selectedDay.value ? deadlineCount(selectedDay.value) : null);
const localDayResult = computed(() => {
  if (selectedCount.value === 0) return EMPTY;
  if (selectedCount.value === null || page.value || !upcoming.value) return null;
  const items = upcoming.value.items.filter(item => item.due_date === selectedDay.value && item.status !== 'completed');
  return items.length === selectedCount.value ? {items, has_more:false} : null;
});
const dayToFetch = computed(() => (monthSummary.value || monthError.value) && !localDayResult.value ? selectedDay.value : '');

watch([dayToFetch, page, ...refreshing, retryDay], async ([day, currentPage], _, onCleanup) => {
  const call = new AbortController();
  onCleanup(() => call.abort());
  dayResult.value = null;
  dayError.value = '';
  if (!day) return;
  try {
    const result = await listDeadlines(ACTIVE, {
      due_from:day, due_to:day, limit:PAGE_SIZE, offset:currentPage * PAGE_SIZE,
    }, call.signal);
    if (call.signal.aborted) return;
    if (!result.items.length && currentPage) page.value--;
    else dayResult.value = result;
  } catch (failure) {
    if (!call.signal.aborted) dayError.value = failure.message;
  }
});

const result = computed(() => selectedDay.value ? localDayResult.value ?? dayResult.value : upcoming.value);
const error = computed(() => selectedDay.value ? dayError.value : upcomingError.value);
const rows = computed(() => upcomingDeadlines(result.value?.items ?? [], PAGE_SIZE).map(item => ({
  item, state:urgency(item, now.value),
})));
const showDayPages = computed(() => selectedDay.value && (page.value || result.value?.has_more || selectedCount.value > PAGE_SIZE));
const dayFilterLabel = computed(() => selectedDay.value ? dateLabel(selectedDay.value) : '');

function selectDay(day) {
  selectedDay.value = day;
  page.value = 0;
}
function moveMonth(key) {
  browsedMonth.value = key;
  selectDay('');
}
function resetToday() {
  browsedMonth.value = null;
  selectDay(today.value);
}
function cellLabel(day) {
  const count = deadlineCount(day);
  return dateLabel(day) + (count ? `, ${count} ${count === 1 ? 'deadline' : 'deadlines'}` : '');
}
</script>

<template>
  <section class="panel home-deadlines" aria-labelledby="home-deadlines-title">
    <div class="section-heading home-deadline-heading">
      <h2 id="home-deadlines-title">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18"/>
        </svg>
        Upcoming Deadlines
      </h2>
      <a href="/deadlines" aria-label="View all deadlines">View All</a>
    </div>

    <LoadingSkeleton v-if="!calendarReady" variant="home-deadlines" :count="calendar.weeks.length" label="Loading upcoming deadlines."/>
    <div v-else class="home-deadline-layout">
      <div class="home-deadline-calendar">
        <div class="home-deadline-toolbar home-deadline-month">
          <button class="home-deadline-control home-deadline-arrow" type="button" aria-label="Previous month"
            :disabled="previousMonth === month" @click="moveMonth(previousMonth)">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m10 4-4 4 4 4"/></svg>
          </button>
          <strong id="home-deadline-month" aria-live="polite">{{ monthName }}</strong>
          <button class="home-deadline-control home-deadline-arrow" type="button" aria-label="Next month"
            :disabled="nextMonth === month" @click="moveMonth(nextMonth)">
            <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m6 4 4 4-4 4"/></svg>
          </button>
          <button class="home-deadline-control" type="button" @click="resetToday">Today</button>
        </div>
        <table class="home-deadline-grid" aria-labelledby="home-deadline-month">
          <thead><tr><th v-for="day in DAYS" :key="day" scope="col">{{ day }}</th></tr></thead>
          <tbody>
            <tr v-for="(week, index) in calendar.weeks" :key="index">
              <td v-for="(day, column) in week" :key="column">
                <button v-if="day" type="button" class="home-deadline-day"
                  :class="monthSummary?.get(day)?.color && 'tone-' + monthSummary.get(day).color"
                  :aria-label="cellLabel(day)" :aria-pressed="day === selectedDay"
                  :aria-current="day === today ? 'date' : undefined" @click="selectDay(day)">
                  <span class="home-deadline-day-number">{{ Number(day.slice(-2)) }}</span>
                  <span class="home-deadline-dots" aria-hidden="true">
                    <span v-for="dot in Math.min(deadlineCount(day), 3)" :key="dot"></span>
                  </span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <p v-if="monthError" class="inline-error home-deadline-feedback" role="alert">
          {{ monthError }} <button type="button" class="home-deadline-control" @click="retryMonth++">Retry calendar</button>
        </p>
        <span v-else-if="!monthSummary" class="sr-only" role="status">Loading deadline indicators.</span>
      </div>

      <div class="home-deadline-results">
        <div class="home-deadline-toolbar home-deadline-filter">
          <a v-if="!selectedDay && result?.has_more && !error" class="home-deadline-more" href="/deadlines">See more deadlines</a>
          <strong v-else aria-live="polite">{{ dayFilterLabel }}</strong>
          <button type="button" class="home-deadline-control" :aria-pressed="!selectedDay" aria-label="All dates" @click="selectDay('')">All</button>
        </div>
        <p v-if="error" class="inline-error home-deadline-feedback" role="alert">
          {{ error }}
          <button v-if="selectedDay" type="button" class="home-deadline-control" @click="retryDay++">Retry</button>
          <button v-else type="button" class="home-deadline-control" @click="retryUpcoming++">Retry</button>
        </p>
        <LoadingSkeleton v-else-if="!result" variant="home-deadline-rows" label="Loading deadlines."/>
        <ul v-else-if="rows.length" class="home-deadline-list" :aria-label="dayFilterLabel ? 'Deadlines for ' + dayFilterLabel : 'Upcoming deadlines'">
          <li v-for="{item, state} in rows" :key="item.id">
            <a class="home-deadline-entry" :class="[item.subject && 'tone-' + item.subject.color, 'deadline-' + state]"
              :href="'/deadlines?deadline=' + item.id">
              <span class="home-deadline-entry-line">
                <strong class="home-deadline-truncate" :title="item.title">{{ item.title }}</strong>
                <small v-if="state !== 'upcoming'" class="deadline-urgency">{{ URGENCY_LABELS[state] }}</small>
              </span>
              <span class="home-deadline-entry-line home-deadline-meta">
                <time :datetime="item.due_at" :title="item.timezone">{{ dateLabel(item.due_date) }} · {{ formatTime(fromApiTime(item.due_time), timeFormat) }}</time>
                <span v-if="item.subject" class="home-deadline-truncate home-deadline-subject" :title="item.subject.name">{{ item.subject.name }}</span>
              </span>
            </a>
          </li>
        </ul>
        <p v-else class="deadline-message home-deadline-feedback" role="status">
          {{ selectedDay ? 'No unfinished deadlines for this date.' : 'No upcoming deadlines.' }}
        </p>
        <nav v-if="showDayPages" class="home-deadline-pagination" aria-label="Selected day pages">
          <button type="button" class="home-deadline-control" :disabled="!page || !result" @click="page--">Previous</button>
          <span aria-live="polite">Page {{ page + 1 }}</span>
          <button type="button" class="home-deadline-control" :disabled="!result?.has_more" @click="page++">Next</button>
        </nav>
      </div>
    </div>
  </section>
</template>
