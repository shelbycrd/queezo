<script setup>
import {computed, nextTick, reactive, ref, watch} from 'vue';
import {useRoute, useRouter} from 'vue-router';
import {showNotice} from '../services/notice.js';
import {account} from '../services/session.js';
import {deadlineChanges, deleteDeadline, getDeadline, listDeadlines, loadDeadlinePreferences, saveDeadline} from '../services/deadline-api.js';
import {
  PRIORITIES, STATUSES, TYPES, dateLabel, localDateKey, monthDays, monthLabel, rememberView, savedView, shiftMonth,
} from '../services/deadlines.js';
import {loadSchedule, schedule, timeFormat} from '../services/schedule-store.js';
import {useEvent, useLifetime} from '../composables/lifecycle.js';
import {useNow} from '../composables/clock.js';
import DeadlineEditor from '../components/DeadlineEditor.vue';
import DeadlinePreferences from '../components/DeadlinePreferences.vue';
import DeadlineRows from '../components/DeadlineRows.vue';
import LoadingSkeleton from '../components/LoadingSkeleton.vue';
import SegmentedSwitch from '../components/SegmentedSwitch.vue';

const MODES = [{value:'list', label:'List'}, {value:'calendar', label:'Calendar'}];
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const PAGE_SIZE = 25;
const {active, signal} = useLifetime();
const route = useRoute();
const router = useRouter();
const now = useNow();
const today = computed(() => localDateKey(now.value));
const mode = ref(savedView(window, account.value?.id));
const history = ref(false), historySort = ref('completed_desc'), page = ref(0), retry = ref(0);
const month = ref(today.value.slice(0,7)), selectedDay = ref(today.value);
const filters = reactive({subject_id:'', type:'', status:'active', priority:''});
const calendar = computed(() => !history.value && mode.value === 'calendar');
const calendarData = computed(() => monthDays(month.value));
const filterValues = computed(() => ({...filters, status:history.value ? 'completed' : filters.status}));
const filtered = computed(() => Boolean(filters.subject_id || filters.type || filters.priority));
const results = ref(null), summary = ref(null);
const listError = ref(''), monthError = ref(''), auxiliaryError = ref('');
const editor = ref(), preferences = ref(), removeDialog = ref(), removeItem = ref(null), heading = ref();
const updating = ref(false), deleteError = ref(''), defaultZone = ref(null);
const subjects = computed(() => schedule.value?.subjects ?? []);
const dayLookup = computed(() => new Map((summary.value?.days ?? []).map(day => [day.date, day])));

async function loadSettings() {
  auxiliaryError.value = '';
  const results = await Promise.allSettled([loadSchedule(), loadDeadlinePreferences(signal)]);
  if (!active()) return;
  if (results[1].status === 'fulfilled') defaultZone.value = results[1].value.timezone;
  if (results.some(result => result.status === 'rejected')) auxiliaryError.value = 'Some subject or reminder preferences could not be loaded.';
}
void loadSettings();
useEvent(document, 'visibilitychange', () => {
  if (document.hidden || removeDialog.value?.open) return;
  void loadSettings();
  retry.value++;
});

watch([filterValues, selectedDay, calendar, historySort, history], () => { page.value = 0; }, {flush:'sync'});
watch([filterValues, page, calendar, selectedDay, historySort, history, deadlineChanges, retry],
  async (_, __, onCleanup) => {
    const call = new AbortController();
    onCleanup(() => call.abort());
    results.value = null;
    listError.value = '';
    const options = {limit:PAGE_SIZE, offset:page.value * PAGE_SIZE, sort:history.value ? historySort.value : 'due'};
    if (calendar.value) Object.assign(options, {due_from:selectedDay.value, due_to:selectedDay.value});
    try {
      const response = await listDeadlines(filterValues.value, options, call.signal);
      if (!call.signal.aborted) {
        if (!response.items.length && page.value) page.value--;
        else results.value = response;
      }
    } catch (failure) {
      if (!call.signal.aborted) listError.value = failure.message;
    }
  }, {immediate:true});
watch([filterValues, calendar, month, deadlineChanges, retry], async (_, __, onCleanup) => {
  const call = new AbortController();
  onCleanup(() => call.abort());
  summary.value = null;
  monthError.value = '';
  if (!calendar.value) return;
  try {
    const {from, to} = calendarData.value;
    const response = await listDeadlines(filterValues.value, {calendar:true, due_from:from, due_to:to}, call.signal);
    if (!call.signal.aborted) summary.value = response;
  } catch (failure) {
    if (!call.signal.aborted) monthError.value = failure.message;
  }
}, {immediate:true});

watch(() => route.query.deadline, async (id, _, onCleanup) => {
  if (typeof id !== 'string' || !/^[1-9]\d{0,14}$/.test(id)) return;
  const call = new AbortController();
  onCleanup(() => call.abort());
  try {
    const item = await getDeadline(id, call.signal);
    if (!call.signal.aborted) await editor.value?.open(item);
  } catch (failure) {
    if (!call.signal.aborted) showNotice(failure.message);
  } finally {
    if (!call.signal.aborted) void router.replace({query:{...route.query, deadline:undefined}});
  }
}, {immediate:true});

function changeMode(value) {
  mode.value = value;
  rememberView(window, account.value?.id, value);
}
function switchHistory(value) {
  history.value = value;
  void nextTick(() => heading.value?.focus());
}
function moveMonth(direction) {
  const next = shiftMonth(month.value, direction);
  if (next === month.value) return;
  month.value = next;
  selectedDay.value = today.value.startsWith(next) ? today.value : next + '-01';
}
function confirmRemove(item) {
  removeItem.value = item;
  deleteError.value = '';
  removeDialog.value.showModal();
}
async function remove() {
  if (updating.value) return;
  updating.value = true;
  deleteError.value = '';
  try {
    await deleteDeadline(removeItem.value.id);
    if (active()) {
      removeDialog.value.close();
      showNotice('Deadline deleted.', true);
      void nextTick(() => heading.value?.focus());
    }
  } catch (failure) {
    if (active()) deleteError.value = failure.message;
  } finally {
    if (active()) updating.value = false;
  }
}
async function setStatus(item, status) {
  if (updating.value || item.status === status) return;
  updating.value = true;
  try {
    await saveDeadline(item.id, {status});
    if (active()) {
      showNotice(status === 'completed' ? 'Deadline completed.' : item.status === 'completed' ? 'Deadline reopened.' : 'Status updated.', true);
      void nextTick(() => heading.value?.focus());
    }
  } catch (failure) {
    if (active()) showNotice(failure.message);
  } finally {
    if (active()) updating.value = false;
  }
}
</script>

<template>
  <div class="deadline-page">
    <div class="page-heading">
      <h1>Deadline Tracker</h1>
      <div class="actions deadline-toolbar">
        <button type="button" class="secondary flat-button" @click="preferences.open()">Reminder Preferences</button>
        <button type="button" @click="editor.open(null, calendar ? selectedDay : null)">Add Deadline</button>
      </div>
    </div>
    <p v-if="auxiliaryError" class="deadline-message" role="status">{{ auxiliaryError }}
      <button type="button" class="secondary small flat-button" @click="loadSettings">Retry</button>
    </p>
    <section class="panel deadline-panel" aria-labelledby="deadlines-section">
      <div class="section-heading deadline-section-heading">
        <h2 id="deadlines-section" ref="heading" tabindex="-1">{{ history ? 'Completed History' : 'Your Deadlines' }}</h2>
        <div class="actions">
          <SegmentedSwitch v-if="!history" :model-value="mode" :options="MODES" label="Deadline view" @update:model-value="changeMode"/>
          <button type="button" class="secondary flat-button" @click="switchHistory(!history)">
            {{ history ? 'Back to Active Deadlines' : 'Completed History' }}
          </button>
        </div>
      </div>
      <fieldset class="deadline-filters">
        <legend class="sr-only">Filter deadlines</legend>
        <div class="deadline-field"><label for="deadline-filter-subject">Subject</label>
          <select id="deadline-filter-subject" v-model="filters.subject_id"><option value="">All subjects</option>
            <option v-for="subject in subjects" :key="subject.id" :value="subject.id">{{ subject.name }}</option>
          </select>
        </div>
        <div class="deadline-field"><label for="deadline-filter-type">Type</label>
          <select id="deadline-filter-type" v-model="filters.type"><option value="">All types</option>
            <option v-for="(label,key) in TYPES" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <div class="deadline-field"><label for="deadline-filter-priority">Priority</label>
          <select id="deadline-filter-priority" v-model="filters.priority"><option value="">All priorities</option>
            <option v-for="(label,key) in PRIORITIES" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <div v-if="!history" class="deadline-field"><label for="deadline-filter-status">Status</label>
          <select id="deadline-filter-status" v-model="filters.status"><option value="active">Unfinished</option>
            <option value="all">All statuses</option>
            <option v-for="(label,key) in STATUSES" :key="key" :value="key">{{ label }}</option>
          </select>
        </div>
        <div v-else class="deadline-field"><label for="deadline-history-sort">Sort by</label>
          <select id="deadline-history-sort" v-model="historySort">
            <option value="completed_desc">Completed most recently</option>
            <option value="completed_asc">Completed oldest first</option>
            <option value="due">Original due date</option>
          </select>
        </div>
      </fieldset>

      <template v-if="calendar">
        <div class="deadline-month-heading">
          <button type="button" class="secondary small flat-button" aria-label="Previous month" :disabled="month === '1900-01'"
            @click="moveMonth(-1)">‹</button>
          <h3 id="deadline-month" aria-live="polite">{{ monthLabel(month) }}</h3>
          <button type="button" class="secondary small flat-button" aria-label="Next month" :disabled="month === '9998-12'"
            @click="moveMonth(1)">›</button>
        </div>
        <p v-if="monthError" class="inline-error" role="alert">{{ monthError }} <button type="button" class="secondary small flat-button" @click="retry++">Retry</button></p>
        <LoadingSkeleton v-else-if="!summary" variant="deadline-calendar" :count="calendarData.weeks.length * 7" label="Loading calendar."/>
        <table v-else class="deadline-calendar" aria-labelledby="deadline-month">
          <thead><tr><th v-for="day in WEEK" :key="day" scope="col">{{ day }}</th></tr></thead>
          <tbody>
            <tr v-for="(week,index) in calendarData.weeks" :key="index">
              <td v-for="(day,column) in week" :key="column">
                <button v-if="day" type="button" class="deadline-date" :class="dayLookup.get(day)?.color && 'tone-' + dayLookup.get(day).color"
                  :aria-label="dateLabel(day) + ', ' + (dayLookup.get(day)?.count ?? 0) + ' deadlines'"
                  :aria-pressed="selectedDay === day" :aria-current="today === day ? 'date' : undefined" @click="selectedDay = day">
                  <span>{{ Number(day.slice(-2)) }}</span>
                  <span v-if="dayLookup.has(day)" class="deadline-date-summary">
                    <span class="deadline-date-count">{{ dayLookup.get(day).count }}</span>
                    <span class="deadline-date-title">{{ dayLookup.get(day).title }}</span>
                  </span>
                </button>
              </td>
            </tr>
          </tbody>
        </table>
        <h3 class="deadline-selected-day">Deadlines for {{ dateLabel(selectedDay) }}</h3>
      </template>

      <p v-if="listError" class="inline-error" role="alert">{{ listError }} <button type="button" class="secondary small flat-button" @click="retry++">Retry</button></p>
      <LoadingSkeleton v-else-if="!results" variant="deadline-rows" label="Loading deadlines."/>
      <template v-else>
        <DeadlineRows v-if="results.items.length" :items="results.items" :current="now" :format="timeFormat" :busy="updating"
          @edit="editor.open($event)" @remove="confirmRemove" @status="setStatus"/>
        <p v-else class="deadline-message">{{ filtered || (!history && filters.status !== 'active') ? 'No deadlines match these filters.' :
          history ? 'No completed deadlines yet.' : calendar ? 'No deadlines for this date.' : 'No active deadlines yet.' }}</p>
        <nav v-if="page || results.has_more" class="actions deadline-pagination" aria-label="Deadline results pages">
          <button type="button" class="secondary small flat-button" :disabled="!page" @click="page--">Previous</button>
          <span>Page {{ page + 1 }}</span>
          <button type="button" class="secondary small flat-button" :disabled="!results.has_more" @click="page++">Next</button>
        </nav>
      </template>
    </section>
    <DeadlineEditor ref="editor" :subjects="subjects" :format="timeFormat" :default-zone="defaultZone"
      @edited="heading?.focus()"/>
    <DeadlinePreferences ref="preferences" @saved="defaultZone = $event.timezone"/>
    <Teleport to="body">
      <dialog ref="removeDialog" class="profile-dialog schedule-confirm deadline-dialog" aria-labelledby="deadline-delete-title"
        @cancel="updating && $event.preventDefault()">
        <h2 id="deadline-delete-title">Delete deadline?</h2>
        <p>Delete “{{ removeItem?.title }}”? This also removes its reminders and its entry in Completed History.</p>
        <p v-if="deleteError" class="inline-error" role="alert">{{ deleteError }}</p>
        <div class="actions deadline-dialog-actions">
          <button type="button" class="secondary flat-button" :disabled="updating" autofocus @click="removeDialog.close()">Cancel</button>
          <button type="button" class="danger flat-button" :disabled="updating" @click="remove">{{ updating ? 'Deleting…' : 'Delete Deadline' }}</button>
        </div>
      </dialog>
    </Teleport>
  </div>
</template>
