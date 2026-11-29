<script setup>
import {computed, nextTick, onScopeDispose, ref, watch} from 'vue';
import {api} from '../../js/api.js';
import {friendsOpen, openFriends} from '../services/friends.js';
import {sortFriends} from '../services/home.js';
import {avatarUrl, profilePath} from '../services/profiles.js';
import {roomPath} from '../services/rooms.js';
import {navigate} from '../services/navigation.js';
import {showNotice} from '../services/notice.js';
import {useEvent, useLifetime} from '../composables/lifecycle.js';
import LoadingSkeleton from './LoadingSkeleton.vue';

// Friends widget on Home: searchable list; clicking a friend opens a small menu to the left of the row.
const {signal, active} = useLifetime();
const friends = ref(null), failed = ref(false), search = ref('');
const query = computed(() => search.value.trim().toLocaleLowerCase());
const shown = computed(() => (friends.value || []).filter(friend =>
  !query.value || [friend.username, friend.display_name].some(value => value?.toLocaleLowerCase().includes(query.value))));

// One read on load, refreshed when the Friends drawer closes (requests may have been accepted). No polling.
async function load() {
  try {
    const result = await api('/friends', {signal});
    if (active()) { friends.value = sortFriends(result.friends); failed.value = false; }
  } catch { if (active() && !friends.value) failed.value = true; }
}
void load();
watch(friendsOpen, open => { if (!open) void load(); });

const MENU_WIDTH = 196, MENU_HEIGHT = 104, GAP = 10;
const selected = ref(null), position = ref({left: 0, top: 0}), menu = ref(), rows = new Map();
const inviting = ref(false);
function place(row) {
  const box = row.getBoundingClientRect();
  const fitsLeft = box.left - GAP - MENU_WIDTH >= 8;
  const left = fitsLeft ? box.left - GAP - MENU_WIDTH : Math.max(8, Math.min(box.left, innerWidth - MENU_WIDTH - 8));
  const wanted = fitsLeft ? box.top : box.bottom + 6;
  position.value = {left, top: Math.max(8, Math.min(wanted, innerHeight - MENU_HEIGHT - 8))};
}
function toggle(friend, event) {
  if (selected.value === friend.username) { close(); return; }
  rows.set(friend.username, event.currentTarget);
  place(event.currentTarget);
  selected.value = friend.username;
  void nextTick(() => menu.value?.querySelector('a, button')?.focus());
}
function close(restoreFocus = false) {
  const name = selected.value;
  selected.value = null;
  if (restoreFocus && name) rows.get(name)?.focus();
}
useEvent(document, 'pointerdown', event => {
  if (selected.value && !menu.value?.contains(event.target) && !rows.get(selected.value)?.contains(event.target)) close();
});
useEvent(window, 'resize', () => close());
useEvent(window, 'scroll', () => close());
useEvent(document, 'keydown', event => { if (event.key === 'Escape' && selected.value) { event.stopPropagation(); close(true); } });
watch(search, () => close());

async function invite(friend) {
  if (inviting.value) return;
  inviting.value = true;
  try {
    const room = await api('/rooms', {method: 'POST', body: {username: friend.username}});
    if (active()) { close(); void navigate(roomPath(room.code)); }
  } catch (error) { if (active()) showNotice(error.message); }
  finally { inviting.value = false; }
}
const current = computed(() => friends.value?.find(friend => friend.username === selected.value));
onScopeDispose(() => rows.clear());
</script>

<template>
  <section class="panel friends-panel home-friends" aria-labelledby="home-friends-heading">
    <div class="section-heading"><h2 id="home-friends-heading">Friends</h2><button type="button" id="home-friends" class="secondary small flat-button" aria-haspopup="dialog" @click="openFriends">Add Friends and Requests</button></div>
    <LoadingSkeleton v-if="!friends && !failed" variant="list" :count="3" label="Loading friends…"/>
    <p v-else-if="failed" class="muted">Couldn’t load your friends.</p>
    <template v-else-if="friends.length">
      <label class="sr-only" for="home-friend-search">Search friends</label>
      <input id="home-friend-search" v-model="search" class="home-friend-search" type="search" placeholder="Search friends…" autocomplete="off" maxlength="60">
      <p class="sr-only" role="status" aria-live="polite">{{ query ? shown.length + ' friends match' : '' }}</p>
      <ul v-if="shown.length" class="home-friend-list" @scroll.passive="close()">
        <li v-for="friend in shown" :key="friend.username">
          <button type="button" class="home-friend-row" aria-haspopup="menu" :aria-expanded="selected === friend.username" @click="toggle(friend, $event)">
            <span class="friend-avatar" aria-hidden="true"><img :src="avatarUrl(friend.avatar)" alt="" width="42" height="42"><span class="presence-dot" :class="friend.online ? 'online' : 'offline'"></span></span>
            <span class="home-friend-name"><strong>{{ friend.display_name }}</strong><small>{{ friend.online ? 'Online' : 'Offline' }}</small></span>
          </button>
        </li>
      </ul>
      <p v-else class="muted">No friends match your search.</p>
    </template>
    <p v-else class="muted">No friends yet.</p>

    <Teleport to="body">
      <div v-if="current" ref="menu" class="friend-popout" role="menu" :aria-label="'Actions for ' + current.display_name" :style="{left: position.left + 'px', top: position.top + 'px', width: MENU_WIDTH + 'px'}">
        <a role="menuitem" class="button secondary small flat-button" :href="profilePath(current.username)" @click="close()">View Profile</a>
        <button role="menuitem" type="button" class="secondary small flat-button" :disabled="inviting" @click="invite(current)">Invite to Study Room</button>
      </div>
    </Teleport>
  </section>
</template>
