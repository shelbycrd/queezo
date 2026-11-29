<script setup>
import {computed, nextTick, reactive, ref, watch} from 'vue';
import {icon} from '../../js/icons.js';
import {useLifetime} from '../composables/lifecycle.js';
import {saveDeadline} from '../services/deadline-api.js';
import {browserZone, localDateKey, parseOffsets, PRIORITIES, STATUSES, TYPES} from '../services/deadlines.js';
import {convertDraft, draftFromMinutes, formatTime, fromApiTime, parseDraft, toApiTime} from '../services/schedule.js';
import {showNotice} from '../services/notice.js';
import {setTimeFormat} from '../services/schedule-store.js';
import ScheduleTimePicker from './ScheduleTimePicker.vue';
import SegmentedSwitch from './SegmentedSwitch.vue';

const props = defineProps({subjects:{type:Array, required:true}, format:{type:String, required:true}, defaultZone:String});
const emit = defineEmits(['edited']);
const {active} = useLifetime();
const dialog = ref(), picker = ref(), item = ref(null);
const form = reactive({});
const pending = ref(false), error = ref(''), dirty = ref(false), confirmExit = ref(false);
const FORMATS = [{value:'12h', label:'12H'}, {value:'24h', label:'24H'}];
const PERIODS = [{value:'AM', label:'AM'}, {value:'PM', label:'PM'}];
const defaultTime = 23 * 60 + 59;
const defaultLabel = computed(() => formatTime(defaultTime, props.format));
const heading = computed(() => item.value ? 'Edit deadline' : 'Add deadline');
const lockedDue = computed(() => item.value?.status === 'completed' && form.status === 'completed');

async function open(deadline, day = null) {
  item.value = deadline ?? null;
  const base = draftFromMinutes(deadline ? fromApiTime(deadline.due_time) : defaultTime, props.format);
  Object.assign(form, {
    title:deadline?.title ?? '', type:deadline?.type ?? 'assignment', subject_id:deadline?.subject_id ?? null,
    description:deadline?.description ?? '', due_date:deadline?.due_date ?? day ?? localDateKey(new Date()),
    time:deadline ? base : {...base, text:''}, timezone:deadline?.timezone ?? props.defaultZone ?? browserZone(),
    priority:deadline?.priority ?? 'medium', status:deadline?.status ?? 'pending',
    reminder_mode:deadline?.reminder_mode ?? 'default', offsets:deadline?.reminder_offsets.join(', ') ?? '',
  });
  dirty.value = false;
  confirmExit.value = false;
  error.value = '';
  await nextTick();
  dialog.value?.showModal();
}
defineExpose({open});
watch(() => props.format, (to, from) => {
  if (form.time) form.time = convertDraft(form.time, from, to);
});
function changeFormat(format) {
  setTimeFormat(format).catch(failure => { if (active()) error.value = failure.message; });
}
function openClock(event) {
  event.currentTarget.focus();
  void picker.value.open(parseDraft(form.time, props.format).minutes ?? defaultTime, 'Due time');
}
function setTime(minutes) {
  form.time = draftFromMinutes(minutes, props.format);
  dirty.value = true;
}
function tryClose() {
  if (pending.value) return;
  if (dirty.value) confirmExit.value = true;
  else dialog.value.close();
}
async function submit() {
  if (pending.value) return;
  error.value = '';
  const {time, offsets, ...fields} = form;
  if (!fields.title.trim()) { error.value = 'Enter a title.'; return; }
  const parsed = time.text.trim() ? parseDraft(time, props.format) : null;
  const custom = fields.reminder_mode === 'custom' ? parseOffsets(offsets) : [];
  if (parsed?.error) { error.value = parsed.error; return; }
  if (fields.reminder_mode === 'custom' && !custom?.length) {
    error.value = 'Enter 1 to 5 reminder offsets from 0 to 10080 minutes.';
    return;
  }
  pending.value = true;
  try {
    await saveDeadline(item.value?.id, {...fields, title:fields.title.trim(), description:fields.description.trim() || null,
      due_time:parsed ? toApiTime(parsed.minutes) : null, reminder_offsets:custom});
    if (active()) {
      dialog.value.close();
      showNotice(item.value ? 'Deadline updated.' : 'Deadline added.', true);
      if (item.value) emit('edited');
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
    <dialog ref="dialog" class="profile-dialog deadline-dialog deadline-editor" aria-labelledby="deadline-editor-title"
      @cancel.prevent="tryClose">
      <div class="dialog-heading"><h2 id="deadline-editor-title">{{ heading }}</h2></div>
      <form v-if="form.time" aria-labelledby="deadline-editor-title" @submit.prevent="submit" @input="dirty = true">
        <fieldset class="deadline-form" :disabled="pending">
          <legend class="sr-only">Deadline details</legend>
          <div class="deadline-field deadline-wide">
            <label for="deadline-title">Title (required)</label>
            <input id="deadline-title" v-model="form.title" required maxlength="120" autofocus>
          </div>
          <div class="deadline-field">
            <label for="deadline-date">Due date (required)</label>
            <input id="deadline-date" v-model="form.due_date" type="date" min="1900-01-01" max="9998-12-31" :disabled="lockedDue" required>
          </div>
          <div class="deadline-field deadline-format">
            <SegmentedSwitch :model-value="format" :options="FORMATS" label="Time format" @update:model-value="changeFormat"/>
          </div>
          <div class="deadline-field">
            <label for="deadline-type">Type</label>
            <select id="deadline-type" v-model="form.type"><option v-for="(label, key) in TYPES" :key="key" :value="key">{{ label }}</option></select>
          </div>
          <div class="deadline-field">
            <label for="deadline-subject">Subject</label>
            <select id="deadline-subject" v-model="form.subject_id"><option :value="null">No linked subject</option>
              <option v-for="subject in subjects" :key="subject.id" :value="subject.id">{{ subject.name }}</option>
            </select>
          </div>
          <div class="deadline-field">
            <label for="deadline-time">Due time (optional)</label>
            <div class="time-control">
              <input id="deadline-time" v-model="form.time.text" inputmode="numeric" maxlength="5" :placeholder="defaultLabel.split(' ')[0]"
                autocomplete="off" aria-describedby="deadline-time-help" :disabled="lockedDue">
              <SegmentedSwitch v-if="format === '12h'" v-model="form.time.period" :options="PERIODS" label="Due time AM or PM" :disabled="lockedDue"
                @update:model-value="dirty = true"/>
              <button type="button" class="secondary flat-button time-picker-button" aria-label="Pick due time"
                aria-haspopup="dialog" :disabled="lockedDue" @click="openClock" v-html="icon('clock')"></button>
            </div>
            <small id="deadline-time-help">{{ lockedDue ? 'Reopen to change the original due time.' : 'Leave blank for ' + defaultLabel + '.' }}</small>
          </div>
          <div class="deadline-field deadline-wide">
            <label for="deadline-timezone">Time zone (required)</label>
            <input id="deadline-timezone" v-model.trim="form.timezone" maxlength="80" :disabled="lockedDue" required aria-describedby="deadline-zone-help">
            <small id="deadline-zone-help">Use a named time zone such as Asia/Manila.</small>
          </div>
          <div class="deadline-field">
            <label for="deadline-priority">Priority</label>
            <select id="deadline-priority" v-model="form.priority"><option v-for="(label, key) in PRIORITIES" :key="key" :value="key">{{ label }}</option></select>
          </div>
          <div class="deadline-field">
            <label for="deadline-status">Status</label>
            <select id="deadline-status" v-model="form.status"><option v-for="(label, key) in STATUSES" :key="key" :value="key">{{ label }}</option></select>
          </div>
          <div class="deadline-field deadline-wide">
            <label for="deadline-description">Description (optional)</label>
            <textarea id="deadline-description" v-model="form.description" maxlength="2000" rows="3"></textarea>
          </div>
          <details class="deadline-wide deadline-reminder-options" :open="form.reminder_mode !== 'default'">
            <summary>Reminder settings</summary>
          <div class="deadline-field">
            <label for="deadline-reminders">Reminders</label>
            <select id="deadline-reminders" v-model="form.reminder_mode">
              <option value="default">Use my defaults</option><option value="custom">Custom offsets</option><option value="disabled">Disabled for this deadline</option>
            </select>
          </div>
          <div v-if="form.reminder_mode === 'custom'" class="deadline-field deadline-wide">
            <label for="deadline-offsets">Minutes before the deadline (required)</label>
            <input id="deadline-offsets" v-model="form.offsets" maxlength="60" aria-describedby="deadline-offset-help">
            <small id="deadline-offset-help">Separate up to five offsets with commas. Use 0 for the due time, or up to 10080 for 7 days before.</small>
          </div>
          </details>
        </fieldset>
        <p v-if="error" class="inline-error" role="alert">{{ error }}</p>
        <p v-if="confirmExit" id="deadline-discard-help" role="status">You have unsaved changes. Save them or discard them to close.</p>
        <div class="actions deadline-dialog-actions">
          <button v-if="confirmExit" type="button" class="danger flat-button" :disabled="pending" aria-describedby="deadline-discard-help"
            @click="dialog.close()">Discard Changes</button>
          <button type="button" class="secondary flat-button" :disabled="pending" @click="confirmExit ? confirmExit = false : tryClose()">
            {{ confirmExit ? 'Keep Editing' : 'Cancel' }}
          </button>
          <button type="submit" :disabled="pending">{{ pending ? 'Saving…' : 'Save Deadline' }}</button>
        </div>
      </form>
    </dialog>
    <ScheduleTimePicker ref="picker" :format="format" :periods="PERIODS" @apply="setTime"/>
  </Teleport>
</template>
