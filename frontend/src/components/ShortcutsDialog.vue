<script setup>
import {nextTick, ref, watch} from 'vue';
import {SHORTCUT_GROUPS, shortcutsOpen} from '../services/shortcuts.js';

// Native modal: the browser traps focus, Esc closes it, and focus returns to the control that opened it.
const dialog = ref();
let opener = null;
watch(shortcutsOpen, async open => {
  await nextTick();
  if (open && !dialog.value.open) { opener = document.activeElement; dialog.value.showModal(); }
  else if (!open && dialog.value?.open) dialog.value.close();
});
function closed() { shortcutsOpen.value = false; opener?.isConnected && opener.focus?.(); opener = null; }
</script>

<template>
  <dialog ref="dialog" class="shortcuts-dialog" aria-labelledby="shortcuts-title" @close="closed" @click="$event.target === dialog && dialog.close()">
    <div class="dialog-heading"><h2 id="shortcuts-title">Keyboard shortcuts</h2><button type="button" class="secondary small flat-button" aria-label="Close shortcuts" @click="dialog.close()">×</button></div>
    <section v-for="group in SHORTCUT_GROUPS" :key="group.title" class="shortcut-group"><h3>{{ group.title }}</h3>
      <dl><template v-for="[key, text] in group.rows" :key="key"><dt><kbd>{{ key }}</kbd></dt><dd>{{ text }}</dd></template></dl></section>
    <p class="muted shortcut-note">Shortcuts pause while you type in a field.</p>
  </dialog>
</template>
