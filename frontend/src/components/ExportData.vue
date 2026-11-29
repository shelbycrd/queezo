<script setup>
import {ref} from 'vue';
import {useLifetime} from '../composables/lifecycle.js';
import {showNotice} from '../services/notice.js';
import {downloadExport, exportSummary} from '../services/data-export.js';

// "Export My Data" section of the account settings. Read-only: it downloads copies, nothing is imported.
const {active, signal} = useLifetime();
const summary = ref(null), problem = ref(''), busy = ref('');

async function load() {
  problem.value = '';
  try { const data = await exportSummary(signal); if (active()) summary.value = data; }
  catch (failure) { if (active()) problem.value = failure.message; }
}
async function save(path, name, label) {
  if (busy.value) return;
  busy.value = path;
  try { await downloadExport(path, name); if (active()) showNotice(`${label} downloaded.`, true); }
  catch (failure) { if (active()) showNotice(failure.message); }
  finally { if (active()) busy.value = ''; }
}
void load();
</script>

<template>
  <section class="profile-security export-data" aria-labelledby="export-data-heading" :aria-busy="!summary && !problem">
    <h3 id="export-data-heading">Export My Data</h3>
    <p class="hint">Download a copy of your own data. It never includes your password, sign-in sessions, share links or anyone else's private data, and it cannot be imported back.</p>
    <div v-if="!summary && !problem" class="skeleton sk-lines" aria-hidden="true"><span class="sk sk-line"></span><span class="sk sk-line"></span><span class="sk sk-line"></span></div>
    <p v-else-if="problem" class="settings-error" role="alert">{{ problem }} <button type="button" class="secondary small flat-button" @click="load">Retry</button></p>
    <template v-else>
      <p class="hint">Included in the full export:</p>
      <ul class="export-list">
        <li v-for="table in summary.tables" :key="table.key"><span>{{ table.label }}</span><small class="muted">{{ table.count }}</small>
          <button type="button" class="secondary small flat-button" :disabled="Boolean(busy)" :aria-label="`Download ${table.label} as CSV`"
            @click="save(`${table.key}.csv`, `queezo-${table.key}.csv`, table.label)">{{ busy === `${table.key}.csv` ? 'Preparing…' : 'CSV' }}</button></li>
        <li v-for="extra in summary.also_in_json" :key="extra" class="export-extra"><span>{{ extra }}</span><small class="muted">JSON only</small></li>
      </ul>
      <div class="actions"><button type="button" class="small" :disabled="Boolean(busy)" @click="save('data.json', 'queezo-export.json', 'Your data')">{{ busy === 'data.json' ? 'Preparing…' : 'Download everything (JSON)' }}</button></div>
    </template>
  </section>
</template>
