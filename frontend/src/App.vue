<script setup>
import {computed, inject, nextTick, onScopeDispose, ref, watch} from 'vue';
import {RouterView, useRoute, useRouter} from 'vue-router';
import {createTarget, globalShortcut, runCreate, searchFocusRequest, shortcutsOpen} from './services/shortcuts.js';
import ShortcutsDialog from './components/ShortcutsDialog.vue';
import {backIcon} from './services/format.js';
import {account} from './services/session.js';
import {avatarUrl} from './services/profiles.js';
import {showNotice, noticeDuration} from './services/notice.js';
import {studyRequest, closeStudyOptions} from './services/study-dialog.js';
import {useEvent} from './composables/lifecycle.js';
import {setPomodoroUser, startPomodoroClock, timerState, timerText, timerAlert, latestAlert, dismissTimerAlert} from './services/pomodoro.js';
import {friendsOpen, closeFriends} from './services/friends.js';
import {buttonFeedback as vButtonFeedback} from './components/ButtonFeedback.js';
import ChangelogMenu from './components/ChangelogMenu.vue';
import DeadlineNotifications from './components/DeadlineNotifications.vue';
import GlobalSearch from './components/GlobalSearch.vue';
import AmbientShapes from './components/AmbientShapes.vue';
import FriendsDrawer from './components/FriendsDrawer.vue';
import RoomInvitations from './components/RoomInvitations.vue';
import NoticePopup from './components/NoticePopup.vue';
import StudyOptions from './components/StudyOptions.vue';

const route = useRoute(), router = useRouter(), auth = inject('auth');
const accountMenu = ref(), main = ref(), notifications = ref();
const inviteCount = ref(0), joinedRoomCount = ref(0);
const deadlineCount = ref(0);
const notificationCount = computed(() => inviteCount.value + deadlineCount.value);
const notificationOpen = ref(false), loggingOut = ref(false);
const navTimer = computed(() => timerState.value.running ? 'Pomodoro · ' + timerText.value : 'Pomodoro');
const section = computed(() => route.meta.nav || route.name);
const back = computed(() => route.meta.back?.(route));
const scopeKey = computed(() => (account.value?.id || 'guest') + ':' + route.path);
onScopeDispose(startPomodoroClock());
watch(() => route.meta.studyFocus, focused => {
  document.body.classList.toggle('study-focus', Boolean(focused));
}, {immediate:true});
onScopeDispose(() => document.body.classList.remove('study-focus'));
watch(() => account.value?.id, id => {
  document.body.classList.toggle('signed-in', Boolean(id));
  setPomodoroUser(id ?? null);
  closeFriends(); closeStudyOptions(); notifications.value?.close();
}, {immediate:true, flush:'sync'});
watch(() => route.path, async () => {
  closeFriends(); closeStudyOptions(); showNotice('');
  if (accountMenu.value) accountMenu.value.open = false;
  await nextTick();
  window.scrollTo(0,0);
  // Preserve intentional dialog or editor autofocus after route changes.
  if (!main.value?.contains(document.activeElement) && !document.querySelector('dialog[open]')) main.value?.focus({preventScroll:true});
});
watch([() => route.meta.title, navTimer], ([title]) => {
  document.title = 'Queezo • ' + (route.name === 'pomodoro' && timerState.value.running ? timerText.value : title || 'Page not found');
}, {immediate:true});
function toggleNotifications() {
  if (notifications.value.open) notifications.value.close();
  else { notifications.value.show(); notificationOpen.value = true; }
}
watch([timerAlert, latestAlert], ([visible], _, cleanup) => {
  if (!visible) return;
  const timeout = setTimeout(dismissTimerAlert,noticeDuration);
  cleanup(() => clearTimeout(timeout));
});
watch(friendsOpen, opened => { if (opened) notifications.value?.close(); });
function closeFromAction(event) {
  if (event.target.closest('.account-menu a,.account-menu button')) accountMenu.value.open = false;
}
useEvent(document, 'click', event => {
  if (accountMenu.value && !accountMenu.value.contains(event.target)) accountMenu.value.open = false;
  if (notifications.value?.open && !notifications.value.contains(event.target) && !event.target.closest('#open-notifications')) notifications.value.close();
});
// Page-level shortcuts (? / N); see services/shortcuts.js for the typing, dialog and study guards.
useEvent(document, 'keydown', event => {
  const command = globalShortcut(event, {dialogOpen: Boolean(document.querySelector('dialog[open]')), studying: Boolean(route.meta.studyFocus)});
  if (!command || !account.value) return;
  if (command === 'help') shortcutsOpen.value = true;
  else if (command === 'search') searchFocusRequest.value++;
  else {
    const target = createTarget(main.value);
    if (target) runCreate(target);
    else { void router.push('/flashcards'); }
  }
  event.preventDefault();
});
useEvent(document, 'keydown', event => {
  if (event.key !== 'Escape') return;
  if (accountMenu.value?.open) {
    accountMenu.value.open = false;
    accountMenu.value.querySelector('summary')?.focus();
  }
  if (notifications.value?.open) {
    notifications.value.close();
    document.getElementById('open-notifications')?.focus();
  }
});
async function logout() {
  if (loggingOut.value) return;
  loggingOut.value = true;
  try { await auth.logout(); } finally { loggingOut.value = false; }
}
</script>
<template>
  <AmbientShapes v-if="route.name !== 'room'"/>
  <header class="site-header" v-button-feedback>
    <a class="brand" href="/home" aria-label="Queezo home"><img class="brand-cloud" src="/assets/queezo-cloud.svg" alt="" width="80" height="80"><span class="brand-name">Queezo</span></a>
    <nav id="main-navigation" aria-label="Main navigation" v-show="account">
      <a href="/home" data-nav="dashboard" :aria-current="section === 'dashboard' ? 'page' : undefined"><span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="m3 10 9-7 9 7v11h-6v-7H9v7H3z"/></svg></span>Home</a>
      <a href="/flashcards" data-nav="decks" :aria-current="section === 'decks' ? 'page' : undefined"><span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="6" y="6" width="15" height="15" rx="3"/><path d="M17 3H6a3 3 0 0 0-3 3v11M10 11h7m-7 4h4"/></svg></span>Flashcards</a>
      <a href="/gwa-calculator" data-nav="gwa" :aria-current="section === 'gwa' ? 'page' : undefined"><span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="3" width="14" height="18" rx="3"/><path d="M8 7h8m-8 5h2m4 0h2m-8 4h2m4 0h2"/></svg></span>GWA Calculator</a>
      <a href="/class-schedule" data-nav="class-schedule" :aria-current="section === 'class-schedule' ? 'page' : undefined"><span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4m8-4v4M4 10h16m-12 4h2m4 0h2m-8 3h2"/></svg></span>Class Schedule</a>
      <a href="/deadlines" data-nav="deadlines" :aria-current="section === 'deadlines' ? 'page' : undefined"><span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="5" y="4" width="14" height="16" rx="3"/><path d="m8 12 3 3 5-6"/></svg></span>Deadline Tracker</a>
      <a href="/pomodoro" data-nav="pomodoro" :aria-current="section === 'pomodoro' ? 'page' : undefined"><span class="nav-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="13" r="8"/><path d="M9 2h6m-3 0v3m0 4v5l3 2"/></svg></span><span id="pomodoro-nav-label">{{ navTimer }}</span></a>
    </nav>
    <a class="sidebar-settings" href="/profile" data-nav="profile" :aria-current="section === 'profile' ? 'page' : undefined"><img :src="avatarUrl(account?.avatar)" alt="" width="24" height="24">My Profile</a>
  </header>
  <div class="top-bar" v-show="account" v-button-feedback>
    <a class="top-bar-brand" href="/home" aria-label="Queezo home"><img class="brand-cloud" src="/assets/queezo-cloud.svg" alt="" width="40" height="40"><span class="brand-name">Queezo</span></a>
    <GlobalSearch v-if="account"/>
  <div id="account-controls" class="account-controls"><ChangelogMenu/><button id="open-notifications" :aria-expanded="notificationOpen" aria-haspopup="dialog" aria-controls="notifications-panel" @click="toggleNotifications" type="button" class="topbar-icon secondary flat-button" aria-label="Open notifications" :aria-description="notificationCount ? notificationCount + ' pending notifications' : undefined"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5zM10 20h4"/></svg><span v-if="notificationCount" class="room-invite-count" aria-hidden="true">{{ notificationCount }}</span></button><details id="account-dropdown" ref="accountMenu" @click="closeFromAction"><summary class="account-trigger"><img class="account-avatar" id="account-avatar" :src="avatarUrl(account?.avatar)" alt="" width="32" height="32"><span id="account-email">{{ account?.display_name || account?.username || account?.email?.split('@')[0] }}</span><span aria-hidden="true">⌄</span></summary><div class="account-menu"><a href="/profile">Profile</a><a href="/help">Help</a><button id="logout" type="button" :disabled="loggingOut" @click="logout">Log out</button></div></details></div>
  </div>
  <aside id="pomodoro-alert" v-button-feedback class="pomodoro-alert" aria-label="Pomodoro notification" :hidden="!timerAlert">
    <div role="status" aria-live="polite"><strong>{{ latestAlert?.title }}</strong><p>{{ latestAlert?.message }}</p></div>
    <div class="actions"><a href="/pomodoro">Open timer</a><button type="button" class="secondary small" id="dismiss-pomodoro-alert" aria-label="Dismiss timer notification" @click="dismissTimerAlert">Dismiss</button></div>
  </aside>
  <main id="app" ref="main" tabindex="-1" v-button-feedback :class="{'has-subpage-back':back || route.name === 'study' || route.name === 'summary'}">
    <a v-if="back" class="subpage-back" :href="back" aria-label="Go back" v-html="backIcon"></a>
    <RouterView v-slot="{Component}"><component :is="Component" :key="scopeKey" /></RouterView>
  </main>
  <FriendsDrawer/>
  <Teleport to="body">
    <dialog id="notifications-panel" ref="notifications" v-button-feedback aria-label="Notifications" @close="notificationOpen = false">
      <div class="drawer-heading"><h2>Notifications</h2><button class="secondary small flat-button" aria-label="Close notifications" @click="notifications.close()">×</button></div>
      <RoomInvitations @count="(invitations,rooms) => { inviteCount = invitations; joinedRoomCount = rooms; }" @navigate="notifications.close()"/>
      <DeadlineNotifications @count="deadlineCount = $event" @navigate="notifications.close()"/>
      <article v-if="latestAlert"><h3>{{ latestAlert.title }}</h3><p>{{ latestAlert.message }}</p><a href="/pomodoro" @click="notifications.close()">Open timer</a></article>
      <div v-else-if="!notificationCount && !joinedRoomCount" class="notifications-empty"><h3>You're all caught up</h3><p>Study invitations, timer updates, and deadline reminders appear here.</p></div>
    </dialog>
  </Teleport>
  <StudyOptions v-if="studyRequest" :request="studyRequest"/>
  <NoticePopup/>
  <ShortcutsDialog v-if="account"/>
</template>
