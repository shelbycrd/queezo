<script setup>
import {ref, watch} from 'vue';
import {account} from '../services/session.js';
import {checkDeadlineReminders, deadlineChanges, dismissDeadlineReminder} from '../services/deadline-api.js';
import {showNotice} from '../services/notice.js';

const emit = defineEmits(['count', 'navigate']);
const items = ref([]), dismissing = ref(null);
let lifetime, refresh;

watch(() => account.value?.id, (id, _, onCleanup) => {
  items.value = [];
  dismissing.value = null;
  emit('count', 0);
  if (!id) return;
  const scope = lifetime = new AbortController();
  let loading = false, rerun = false;
  refresh = async () => {
    if (document.hidden || scope.signal.aborted) return;
    if (loading) { rerun = true; return; }
    loading = true;
    try {
      const result = await checkDeadlineReminders(scope.signal);
      if (!scope.signal.aborted) {
        items.value = result.notifications;
        emit('count', result.unread_count);
      }
    } catch { /* Recheck on the next visible tick or connection return. */ }
    finally {
      loading = false;
      if (rerun) { rerun = false; if (!scope.signal.aborted) void refresh(); }
    }
  };
  const wake = () => { void refresh(); };
  const timer = setInterval(wake, 60_000);
  document.addEventListener('visibilitychange', wake, {signal:scope.signal});
  window.addEventListener('online', wake, {signal:scope.signal});
  wake();
  onCleanup(() => {
    scope.abort();
    clearInterval(timer);
    refresh = null;
  });
}, {immediate:true});

watch(deadlineChanges, () => { void refresh?.(); });

async function dismiss(item) {
  if (dismissing.value !== null || !lifetime || lifetime.signal.aborted) return;
  const scope = lifetime;
  dismissing.value = item.id;
  try {
    await dismissDeadlineReminder(item.id, scope.signal);
    if (!scope.signal.aborted) await refresh?.();
  } catch (failure) {
    if (!scope.signal.aborted) showNotice(failure.message);
  } finally {
    if (!scope.signal.aborted) dismissing.value = null;
  }
}
</script>

<template>
  <section v-if="items.length" class="room-invitations deadline-notifications" aria-label="Deadline reminders">
    <h3>Deadline reminders</h3>
    <article v-for="item in items" :key="item.id">
      <p>{{ item.title }}</p>
      <div class="actions">
        <a :href="'/deadlines?deadline=' + item.deadline_id" @click="emit('navigate')">View Deadline</a>
        <button type="button" class="secondary small flat-button" :aria-label="'Dismiss reminder for ' + item.title"
          :disabled="dismissing !== null" @click="dismiss(item)">Dismiss</button>
      </div>
    </article>
  </section>
</template>
