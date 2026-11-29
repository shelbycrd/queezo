<script setup>
import {reactive, ref} from 'vue';
import {useLifetime} from '../composables/lifecycle.js';
import {loadDeadlinePreferences, saveDeadlinePreferences} from '../services/deadline-api.js';
import {browserZone, parseOffsets, REMINDER_PRESETS} from '../services/deadlines.js';
import {showNotice} from '../services/notice.js';

const emit = defineEmits(['saved']);
const {signal, active} = useLifetime();
const dialog = ref(), loading = ref(false), pending = ref(false), error = ref('');
const form = reactive({enabled:true, presets:[], extra:'', timezone:''});
const ready = ref(false);

async function refresh() {
  loading.value = true;
  ready.value = false;
  error.value = '';
  try {
    const preferences = await loadDeadlinePreferences(signal);
    if (!active()) return;
    const presetValues = REMINDER_PRESETS.map(([value]) => value);
    const offsets = preferences.offsets;
    form.enabled = preferences.enabled;
    form.presets = offsets.filter(value => presetValues.includes(value));
    form.extra = offsets.filter(value => !presetValues.includes(value)).join(', ');
    form.timezone = preferences.timezone ?? '';
    ready.value = true;
  } catch (failure) {
    if (active()) error.value = failure.message;
  } finally {
    if (active()) loading.value = false;
  }
}
function open() {
  dialog.value.showModal();
  void refresh();
}
defineExpose({open});

async function submit() {
  if (pending.value || !ready.value) return;
  const extra = parseOffsets(form.extra);
  const offsets = extra && [...new Set([...form.presets, ...extra])];
  if (!offsets || offsets.length > 5) {
    error.value = 'Use up to five reminder offsets from 0 to 10080 minutes.';
    return;
  }
  if (form.enabled && !offsets.length) {
    error.value = 'Choose at least one default reminder or turn off reminders.';
    return;
  }
  error.value = '';
  pending.value = true;
  try {
    const saved = await saveDeadlinePreferences({enabled:form.enabled, offsets, timezone:form.timezone.trim() || null});
    if (active()) {
      emit('saved', saved);
      dialog.value.close();
      showNotice('Reminder preferences saved.', true);
    }
  } catch (failure) {
    if (active()) error.value = failure.message;
  } finally {
    if (active()) pending.value = false;
  }
}
</script>

<template>
  <Teleport to="body">
    <dialog ref="dialog" class="profile-dialog deadline-dialog" aria-labelledby="reminder-preferences-title"
      @cancel="pending && $event.preventDefault()">
      <div class="dialog-heading"><h2 id="reminder-preferences-title">Reminder preferences</h2></div>
      <p>Reminders appear in Queezo’s Notifications while you’re signed in. If you were offline, recent missed reminders may appear when you return.</p>
      <p v-if="loading" role="status">Loading preferences…</p>
      <form v-if="ready" aria-labelledby="reminder-preferences-title" @submit.prevent="submit">
        <fieldset class="deadline-form" :disabled="pending">
          <legend class="sr-only">Default reminders</legend>
          <label class="deadline-check deadline-wide"><input v-model="form.enabled" type="checkbox"> Enable automatic reminders</label>
          <fieldset class="deadline-offset-list deadline-wide" :disabled="!form.enabled">
            <legend>Default reminder times</legend>
            <label v-for="[value, label] in REMINDER_PRESETS" :key="value" class="deadline-check">
              <input v-model="form.presets" type="checkbox" :value="value">{{ label }}
            </label>
            <div class="deadline-field">
              <label for="additional-reminders">Additional offsets (optional)</label>
              <input id="additional-reminders" v-model="form.extra" maxlength="60" aria-describedby="additional-reminders-help">
              <small id="additional-reminders-help">Minutes before the deadline, separated by commas. Up to five offsets total.</small>
            </div>
          </fieldset>
          <div class="deadline-field deadline-wide">
            <label for="reminder-zone">Default time zone (optional)</label>
            <input id="reminder-zone" v-model="form.timezone" maxlength="80" aria-describedby="reminder-zone-help">
            <small id="reminder-zone-help">Leave blank to use your device time zone ({{ browserZone() }}).</small>
          </div>
        </fieldset>
        <p v-if="error" class="inline-error" role="alert">{{ error }}</p>
        <div class="actions deadline-dialog-actions">
          <button type="button" class="secondary flat-button" :disabled="pending" @click="dialog.close()">Cancel</button>
          <button type="submit" :disabled="pending">{{ pending ? 'Saving…' : 'Save Preferences' }}</button>
        </div>
      </form>
      <template v-else>
        <p v-if="error" class="inline-error" role="alert">{{ error }}</p>
        <div class="actions deadline-dialog-actions">
          <button type="button" class="secondary flat-button" @click="dialog.close()">Close</button>
          <button v-if="error" type="button" @click="refresh">Retry</button>
        </div>
      </template>
    </dialog>
  </Teleport>
</template>
