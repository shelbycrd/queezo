<script setup>
import {PRIORITIES, STATUSES, TYPES, URGENCY_LABELS, dateLabel, dateTimeLabel, urgency} from '../services/deadlines.js';
import {formatTime, fromApiTime} from '../services/schedule.js';

defineProps({items:{type:Array, required:true}, current:{type:Date, required:true}, format:{type:String, required:true}, busy:Boolean});
const emit = defineEmits(['edit', 'remove', 'status']);
function updateStatus(event, item) {
  const selected = event.target.value;
  event.target.value = item.status;
  emit('status', item, selected);
}
</script>

<template>
  <ul class="deadline-rows">
    <li v-for="item in items" :key="item.id" class="deadline-row"
      :class="[item.subject && 'tone-' + item.subject.color, 'deadline-' + (urgency(item, current) ?? 'complete')]">
      <button v-if="item.status !== 'completed'" type="button" class="secondary flat-button deadline-complete"
        :aria-label="'Complete ' + item.title" :disabled="busy" @click="emit('status', item, 'completed')">✓</button>
      <div class="deadline-row-main">
        <h3><button type="button" class="deadline-title-button" :disabled="busy"
          @click="emit('edit', item)">{{ item.title }}</button></h3>
        <p class="deadline-meta"><span v-if="item.subject">{{ item.subject.name }}</span><span>{{ TYPES[item.type] }}</span>
          <span>{{ PRIORITIES[item.priority] }} priority</span></p>
        <p class="deadline-due"><time :datetime="item.due_at">{{ dateLabel(item.due_date) }} · {{ formatTime(fromApiTime(item.due_time), format) }}</time>
          <span class="deadline-zone">{{ item.timezone }}</span>
          <strong v-if="urgency(item, current)" class="deadline-urgency">{{ URGENCY_LABELS[urgency(item, current)] }}</strong></p>
        <p v-if="item.completed_at" class="deadline-meta">Completed <time :datetime="item.completed_at">{{ dateTimeLabel(item.completed_at) }}</time>
          <span>{{ item.completed_late ? 'Late' : 'On time' }}</span></p>
      </div>
      <div class="deadline-row-actions">
        <button v-if="item.status === 'completed'" type="button" class="secondary small flat-button"
          :disabled="busy" @click="emit('status', item, 'pending')">Reopen</button>
        <select v-else :value="item.status" :aria-label="'Status for ' + item.title" :disabled="busy"
          @change="updateStatus($event, item)">
          <option v-for="(label,key) in STATUSES" :key="key" :value="key">{{ label }}</option>
        </select>
        <button type="button" class="danger small flat-button" :aria-label="'Delete ' + item.title" :disabled="busy"
          @click="emit('remove', item)">Delete</button>
      </div>
    </li>
  </ul>
</template>
