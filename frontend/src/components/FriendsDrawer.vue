<script setup>
import {computed, onScopeDispose, ref, shallowRef, watch} from 'vue';
import {api} from '../../js/api.js';
import {account} from '../services/session.js';
import {friendsOpen, friendCount, closeFriends} from '../services/friends.js';
import {showNotice} from '../services/notice.js';
import {useEvent} from '../composables/lifecycle.js';
import {buttonFeedback as vButtonFeedback} from './ButtonFeedback.js';
import LoadingSkeleton from './LoadingSkeleton.vue';

const drawer = ref(), username = ref('');
const requests = ref(), data = shallowRef(null);
const busy = ref(false), sending = ref(false), responding = ref(null), failure = ref(false);
const incoming = computed(() => data.value?.incoming || []);
const outgoing = computed(() => data.value?.outgoing || []);
let controller, generation = 0, presencePending = false;
watch(friendsOpen, opened => {
  controller?.abort();
  generation++;
  if (opened && account.value) {
    data.value = null; username.value = ''; sending.value = false;
    responding.value = null; busy.value = true; failure.value = false;
    drawer.value.showModal();
    void refresh();
  } else drawer.value?.close();
});
watch(() => account.value?.id, () => { friendCount.value = null; void pulse(); }, {immediate:true});
async function refresh(background = false) {
  controller?.abort();
  const call = controller = new AbortController();
  try {
    const result = await api('/friends', {signal:call.signal});
    if (call.signal.aborted || !friendsOpen.value) return;
    friendCount.value = result.friends.length;
    if (background && data.value) {
      if (requests.value?.contains(document.activeElement)) {
        result.incoming = data.value.incoming; result.outgoing = data.value.outgoing;
      }
    }
    data.value = result;
  } catch (error) {
    if (!background && !call.signal.aborted && friendsOpen.value) {
      failure.value = !data.value;
      showNotice(error.message);
    }
  } finally { if (!call.signal.aborted) busy.value = false; }
}
async function send() {
  if (sending.value) return;
  const ticket = generation;
  sending.value = true;
  try {
    await api('/friends/requests', {method:'POST',body:{username:username.value}});
    if (ticket !== generation || !friendsOpen.value) return;
    username.value = '';
    await refresh();
    if (ticket === generation && friendsOpen.value) showNotice('Friend request sent.',true);
  } catch (error) { if (ticket === generation && friendsOpen.value) showNotice(error.message); }
  finally { if (ticket === generation) sending.value = false; }
}
async function respond(from, decision) {
  if (responding.value) return;
  const ticket = generation;
  responding.value = from + ':' + decision;
  try {
    await api('/friends/requests/' + encodeURIComponent(from) + '/respond', {method:'POST',body:{decision}});
    if (ticket === generation && friendsOpen.value) await refresh();
  } catch (error) { if (ticket === generation && friendsOpen.value) showNotice(error.message); }
  finally { if (ticket === generation) responding.value = null; }
}
async function pulse() {
  if (!account.value || document.hidden || presencePending) return;
  presencePending = true;
  try { await api('/friends/presence', {method:'POST'}); }
  catch { /* Presence failures should not interrupt study. */ }
  finally { presencePending = false; }
}
useEvent(document,'visibilitychange',pulse);
const presence = setInterval(pulse,45000);
const background = setInterval(() => {
  if (friendsOpen.value && data.value && !document.hidden && !responding.value && !sending.value) void refresh(true);
},15000);
onScopeDispose(() => { controller?.abort(); clearInterval(presence); clearInterval(background); });
</script>
<template>
  <Teleport to="body">
    <dialog id="friends-drawer" ref="drawer" v-button-feedback aria-labelledby="friends-heading" @close="closeFriends" @click.self="closeFriends">
      <div class="friends-content">
        <div class="drawer-heading"><h2 id="friends-heading">Add Friends &amp; Requests</h2><button type="button" class="secondary flat-button" aria-label="Close" @click="closeFriends">×</button></div>
        <div id="friend-requests" class="friend-requests">
          <form id="add-friend" class="friend-request-panel" @submit.prevent="send"><label for="friend-username">Add by username</label>
            <div class="friend-request-form"><input id="friend-username" v-model="username" name="username" required minlength="3" maxlength="32" pattern="[A-Za-z0-9_]{3,32}" autocomplete="off" placeholder="Username" autofocus>
            <button type="submit" class="small" :disabled="sending">Send request</button></div></form>
          <section id="friend-request-list" class="friend-request-panel" ref="requests" aria-labelledby="friend-requests-heading" :aria-busy="busy">
            <h3 id="friend-requests-heading">Friend requests</h3>
            <div v-for="person in incoming" :key="person.username" class="friend-request"><strong>{{ person.display_name }}</strong> <small>@{{ person.username }}</small>
              <div class="actions"><button class="small" type="button" :disabled="responding === person.username + ':accept'" @click="respond(person.username,'accept')">Accept</button>
              <button class="secondary flat-button small" type="button" :disabled="responding === person.username + ':decline'" @click="respond(person.username,'decline')">Decline</button></div></div>
            <p v-for="person in outgoing" :key="'pending-' + person.username" class="friend-request">Pending · @{{ person.username }}</p>
            <p v-if="!data && failure" class="friend-request friend-empty" role="status">Couldn’t load your requests.</p>
            <LoadingSkeleton v-else-if="!data" variant="friends" :count="2" label="Loading requests…"/>
            <p v-else-if="!incoming.length && !outgoing.length" class="friend-request friend-empty">No pending requests.</p>
          </section>
        </div>
      </div>
    </dialog>
  </Teleport>
</template>
