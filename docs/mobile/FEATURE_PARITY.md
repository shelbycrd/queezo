# Queezo Mobile feature parity checklist

Living checklist for the React Native app in `mobile/`, compared against the website (`frontend/src/`) and the
shared backend. It was built from the website source and backend routers on 2026-12-02 (Phase 4). Update it
whenever a mobile or website academic feature changes, so the next session can resume from it.

## Status key

| Mark | Meaning |
| --- | --- |
| ✅ | Implemented on mobile, type-checked, bundled for Android and iOS |
| ✅ L | As ✅, and the row's server calls were exercised against a disposable live backend (`src/api/__tests__/live.phase4.test.ts`). Notes in brackets narrow what ran. |
| ✅ U | As ✅, and the ported client logic is covered by unit tests that mirror `frontend/tests/` |
| ⚠️ | Implemented with a documented difference from the website |
| ⏭ | Deferred to a named later phase |
| ❌ | Not implemented, no plan yet |
| ⛔ | Implemented locally; blocked on an external account, credential or domain |

**No feature has been verified on a physical device, emulator or simulator.** "Device-verified" is a separate
column that is empty for every row until someone runs the manual checks in `MOBILE_PHASE_4_REPORT.md`.

Data placement follows the website exactly: server-persisted data is read and written through the same APIs,
so changes appear on the other client after a refetch. Per-device data stays per-device (see the last section).

## Navigation and Home

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Bottom tabs: Home, Flashcards, Tools, Social, Profile | sidebar navigation | `app/(app)/(tabs)/_layout.tsx` | ✅ | |
| Greeting by local time (morning, afternoon, evening) with name | `services/home.js` | `features/home/logic.ts` | ✅ | |
| Queezo logo and user avatar | `DashboardView`, `profiles.js` | `Logo`, `Avatar` (same `/assets/profile/*.svg`) | ✅ | |
| Study streak, active-today message, 7-day strip (Asia/Manila days) | `DashboardView` | Home streak indicator → Study Streak sheet | ✅ L | |
| Deck and flashcard counts | `/api/dashboard` | Home | ✅ L | |
| Today's classes with Mon–Sat chips, Now / Up Next, next-class line | `HomeSchedule.vue` | Home + `ScheduleDayList` | ✅ U | |
| Upcoming deadlines (first 4 active) and overdue/soon/in-progress counts | `HomeDeadlines.vue` | Home | ✅ L | |
| Home deadline mini calendar | `HomeDeadlines.vue` | Calendar lives in Deadline Tracker only | ⚠️ | |
| In-app deadline reminders with dismiss (60 s polling) | `DeadlineNotifications.vue` | Home bell → Notifications sheet | ✅ L | |
| Quick-access shortcuts | sidebar | Home shortcut grid | ✅ | |
| Running Pomodoro banner | top bar timer | Home and Tools | ✅ | |
| Public Decks on Home (four newest tiles; search on Decks → Public Decks) | `DashboardView` | `HomeExplore` | ✅ L | |
| Friends widget: online first, profile, Study together | `HomeFriends.vue` | `HomeFriends` | ✅ L | |
| Tools launcher | sidebar | `(tabs)/tools.tsx` | ✅ | |
| Social tab: friends, requests sheet, Add Friend sheet, Find Friends, Study Rooms entry; badge for invitations + requests | Friends drawer, People, Rooms | `(tabs)/social.tsx`, `find-friends`, `study-rooms` | ✅ | |
| Room invitation card on Home and app-wide invite prompt | `RoomInvitations.vue` | Home bell → Notifications sheet, `InvitePrompt` | ✅ L | |
| Profile: identity, bio, interests, joined date, share link | `ProfileView` | `ProfileView` (own and others) | ✅ L | |
| Profile editing and achievements (see Phase 5 sections) | `ProfileEditor`, `ProfileAchievements` | `profile-edit.tsx`, `achievements.tsx` | ✅ L | |
| Personal data export (JSON and per-table CSV) | `ExportData.vue` | Settings hub (Home gear, Profile ⋯), via share sheet | ✅ L | |
| Sign out with confirmation; revoke-failed notice | account menu | Settings hub | ✅ | |
| Global search (decks, my decks, users) with recent visits | `GlobalSearch.vue`, `/api/search` | `search.tsx` (Home and Profile) | ✅ U | |
| Changelog menu and keyboard-shortcuts dialog | top bar | — | ⚠️ desktop-only browser UI; not reproduced | |

## Flashcards

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Deck list with search, sort (newest, oldest, A–Z, most cards), match count | `DecksView.vue` | `(tabs)/flashcards.tsx` | ✅ U | |
| Create deck with title and visibility; 100-deck limit | `DecksView.vue` | create sheet | ✅ L | |
| Rename deck | `DeckView.vue` (prompt) | rename sheet | ✅ L | |
| Delete deck with confirmation | `DeckView.vue` | confirm dialog | ✅ L | |
| Visibility private / unlisted / public; share link | `DeckView.vue`, `VisibilityOptions` | select + system share sheet | ✅ L | |
| Card list: search both sides, newest/oldest order, 20 per page, card numbers | `DeckView.vue` | `deck/[id].tsx` | ✅ U | |
| Add, edit, delete card (two-sided) | `DeckView.vue` | `card-editor.tsx` | ✅ L | |
| 250-character editor limit (legacy longer text keeps editing) | `DeckView.vue` | `card-editor.tsx` | ✅ | |
| Card photo (PNG/JPEG/WebP, 1.5 MiB, 16 MP; one photo per card) | `photos.js`, `DeckView.vue` | `pickPhoto.ts`: originals kept byte-for-byte when within limits; larger PNG/WebP shrunk as PNG (transparency kept); others as JPEG in quality steps | ✅ U (picker not device-tested) | |
| Paragraph, bullet and numbered-list card text | `card-content.js` | `CardContent` | ✅ U | |
| Card draft autosave and restore, stale-draft warning | `drafts.js` | `features/flashcards/drafts.ts` | ✅ U | |
| 150-card deck limit | server + editor | editor, import, add buttons | ✅ L | |
| Bulk select (all matching, max 150), bulk delete, bulk move | `BulkCardToolbar.vue`, `bulk-cards.js` | deck screen selection mode | ✅ L U | |
| JSON import (paste or .json file, 512 KB, validation, idempotent import ID) | `CardImportDialog.vue`, `card-import.js` | `deck-import.tsx` | ✅ L U | |
| Previous session (latest Classic and Multiple-Choice) | `PreviousSession.vue` | deck screen | ✅ L | |
| Study options: mode, unlimited or timed (per question 1–3600 s, per deck 1–180 min) | `StudyOptions.vue`, `study-options.js` | `StudyOptionsSheet` | ✅ U | |
| Classic: reveal, rate Hard/Normal/Easy, server scheduling, progress | `StudyView.vue` | `study/[id].tsx` | ✅ L | |
| Classic timing: question timeout reveals answer; deck timeout ends session | `StudyView.vue` | `study/[id].tsx` | ✅ (client timer; not unit-tested) | |
| Classic exit and summary (6 stats, deck-time notice, study again) | `StudySummary.vue` | `summary/[id].tsx` | ✅ L | |
| Multiple-Choice: progressive preparation, start, retry, continue, cancel | `MultipleChoiceView.vue`, `multiple-choice-session.js` | `multiple-choice/[id].tsx`, `features/study/multipleChoice.ts` | ✅ U (live: create, status, cancel and history only) | |
| AI distractors (server-side Ollama; mobile never calls AI) | backend | unchanged backend | ✅ (not exercised: needs Ollama) | |
| Server grading, second attempt after a first miss, eliminated option | backend + view | `multiple-choice/[id].tsx` | ✅ U (not live: needs prepared questions) | |
| MC timing (question and deck) from server deadlines, timeouts reported | view | controller + screen | ✅ U | |
| MC results (correct, incorrect, timed out, accuracy) | view | completed state | ✅ U | |
| Answer, page-turn and room lock sounds | `audio.js` | `feedback.ts` with WAVs rendered from the same tone recipes (`scripts/generate-sounds.py`), plus haptics | ✅ (not heard on a device) | |
| Study keyboard shortcuts | `card-content.js`, `shortcuts.js` | — (touch UI) | ⚠️ | |
| Shared deck view, shared study, copy a public deck | `SharedView`, `SharedStudyView`, `/shared/...` | see Community section | ✅ L | |
| Study Rooms (multiplayer) | `RoomView` | see Study Rooms section | ✅ L | |

## GWA Calculator

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| 1–15 courses, add and remove, optional subject (120 chars) | `GwaView.vue` | `gwa.tsx` | ✅ U | |
| Units 0.0001–99999999.9999, grade 1.00–5.00, "175" shorthand, blur padding | `gwa-input.js` | `features/gwa/logic.ts` | ✅ U | |
| Calculation on the GWA service (Decimal, honors bands, passing) | `/api/gwa/calculate` | same endpoint | ✅ L | |
| Result: GWA, classification badge, courses, units, grade-scale bar, failed-course note | `GwaView.vue` | result card | ✅ L | |
| Copy result | `CopyButton` | system share sheet | ⚠️ | |
| Clear | `GwaView.vue` | Clear button | ✅ | |

## Pomodoro

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Study / short / long cycle, 4 studies then long break | `pomodoro-core.js` | `features/pomodoro/core.ts` (port) | ✅ U | |
| Start, pause, resume, reset, skip; each phase waits for Start | `PomodoroView.vue` | `pomodoro.tsx` | ✅ U | |
| Durations 0.01–180 minutes, two decimals, apply on reset | core | settings card | ✅ U | |
| Task queue (1–160 chars, 1–99 pomodoros), auto-advance, remove guard | core | tasks card | ✅ U | |
| Account-scoped per-device storage, survives restart | `services/pomodoro.js` (localStorage) | `PomodoroProvider` (AsyncStorage, key `queezo.pomodoro.v1.user.<id>`) | ✅ | |
| Backgrounding: wall-clock deadline, interval credited on return | core | `PomodoroProvider` | ✅ U | |
| Study-day reporting on each finished study interval | `/api/activity/pomodoro` | same endpoint | ✅ L | |
| Timer pauses and saves on sign-out | `setPomodoroUser` | provider unmount | ✅ | |
| In-app alert at each phase change | `timerAlert` | alert card + toast + vibration | ✅ | |
| Timer press sound | `audio.js` (`creamy-keyboard.mp3`) | same MP3, plus a completion chime (app-only) | ✅ (not heard on a device) | |
| System notifications while the app is closed | service worker | one scheduled local notification per running interval; rescheduled on start/pause/reset/skip/settings; cancelled on sign-out | ✅ U (not device-tested) | |

## Class Schedule

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Subjects with name, code, instructor, room, color (8 tones) | `ScheduleSubjectDialog.vue` | `schedule-subject.tsx` | ✅ L | |
| Meeting rows: several days per time slot, per-slot room, up to 14 meetings | dialog, `schedule.js` | editor rows | ✅ L U | |
| Validation: days required, typed times per format, no overnight, 80-char room | `schedule.js` | `features/schedule/logic.ts` | ✅ U | |
| 12H / 24H saved to the account, converts typed entries | `schedule-store.js` | `useScheduleWrites().setFormat` | ✅ L U | |
| Weekly timetable Mon–Sat, Today badge, live Now / Up Next | `ScheduleView.vue` | stacked day cards | ⚠️ (vertical layout) | |
| Sunday-only subjects kept editable | `ScheduleView.vue` | "Other saved classes" | ✅ | |
| Overlap banner (first 4) and per-class overlap marks; live draft warnings | view + dialog | schedule + editor | ✅ L U | |
| Delete class with confirmation | `ScheduleView.vue` | editor | ✅ L | |
| Clear schedule (archived to history) | `ScheduleActions.vue` | schedule screen | ✅ L | |
| History (latest 10), preview, restore | `ScheduleActions.vue` | `schedule-history.tsx` | ✅ L | |
| 40-subject and 200-meeting limits | server | messages surface; editor notice at 40 | ✅ | |
| Clock-dial time picker | `ScheduleTimePicker.vue` | typed time + AM/PM control | ⚠️ | |

## Deadline Tracker

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Create, edit, delete | `DeadlineEditor.vue`, `DeadlinesView.vue` | `deadline-editor.tsx` | ✅ L | |
| Types (6), priorities (3), statuses (3), linked subject | `deadlines.js` | editor selects | ✅ L | |
| Due date and optional time (default 23:59), time zone | editor | editor (typed date + calendar picker) | ✅ L | |
| Completed deadlines lock their due date until reopened | backend + editor | editor | ✅ L | |
| Complete / reopen in one tap | `DeadlinesView.vue` | circle on each row | ✅ L | |
| Reminders: default, custom offsets (≤5, 0–10080 min), disabled | editor | editor | ✅ L U | |
| Reminder preferences: on/off, presets, extra offsets, default time zone | `DeadlinePreferences.vue` | `deadline-preferences.tsx` | ✅ L (save) | |
| List view grouped Overdue / Today / Tomorrow / This Week / Later | `DeadlinesView.vue` | deadlines screen | ✅ U | |
| Calendar view (month grid, counts, selected day list) | `DeadlinesView.vue` | `MonthCalendar` | ✅ L U | |
| List/Calendar choice remembered per account on the device | `savedView` | `features/deadlines/viewMode.ts` | ✅ | |
| Filters: subject, type, priority, status | `DeadlinesView.vue` | filter card | ✅ L U | |
| Completed History with three sorts | `DeadlinesView.vue` | history section | ✅ (live: `completed_desc` only) | |
| Totals: overdue, due soon, in progress | `/deadlines/summary` | stat grid | ✅ L | |
| Urgency badges (Overdue, Due Today, Due Soon, Upcoming) | `deadlines.js` | `DeadlineRow` | ✅ U | |
| Pagination (25 per page) | `DeadlinesView.vue` | Previous / Next | ✅ | |
| Open a deadline from a reminder | `?deadline=` route | Notifications sheet → editor | ✅ | |
| Phone notifications for deadline reminders | — (website is in-app only) | local notifications mirroring each deadline's reminder settings, reconciled on launch, foreground and data changes; ≤ 48 scheduled | ✅ U (not device-tested) | |
| Unsaved-changes prompt when closing the editor | `DeadlineEditor.vue` | `useUnsavedChanges` (also card and class editors) | ✅ (not device-tested) | |

## Profiles, account and achievements (Phase 5)

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Own profile and other users' profiles (`/u/<name>`); private profiles 404 for others | `ProfileView.vue`, `/profiles/users/…` | `ProfileView`, `user/[username].tsx` | ✅ L | |
| Display name (80 chars, once per 14 days, lock date shown) | `ProfileSettings.vue` | `profile-edit.tsx` | ✅ (not live-tested) | |
| Bio (128 characters, counted by code point) | `ProfileAbout.vue` | `profile-edit.tsx` | ✅ L | |
| Interests: up to 5 from the server list, with search suggestions | `ProfileAbout.vue` | `profile-edit.tsx` | ✅ L | |
| Avatar: 10 animals, 10 changes per hour with remaining count | `ProfileEditor.vue` | `profile-edit.tsx` | ✅ L | |
| Visibility public / unlisted / private, with search effects | `ProfileEditor.vue` | `profile-edit.tsx` | ✅ L | |
| Featured deck (public decks only) | `ProfileEditor.vue` | `profile-edit.tsx` | ✅ (not live-tested) | |
| Profile public decks: search, sort, paging | `ProfileView.vue` | `ProfileView` | ✅ | |
| Report a profile (reason + 400 chars; 5 per day, one per target per day) | `ReportProfileDialog.vue` | `ProfileView` sheet | ✅ L | |
| Password change (signs out every session) | `ProfileSettings.vue`, `password-change.js` | `account.tsx` | ✅ L U | |
| Masked email | `ProfileSettings.vue` | `account.tsx` | ✅ U | |
| Achievements: owner sees all with progress (daily "today"); visitors see only earned names; unlocking is server-only | `ProfileAchievements.vue`, `achievements.js` | `achievements.tsx`, `ProfileView` | ✅ L U | |
| Sound preference (Account page) | `AccountView.vue` | Sounds & notifications: study sounds, chat sounds, haptics, per-kind notifications | ✅ | |

## Friends and presence (Phase 5)

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Send a request by username (or a pasted profile link) | `FriendsDrawer.vue` | Social → Add Friend sheet | ✅ L | |
| Accept / decline incoming; list outgoing | `FriendsDrawer.vue` | Social → Requests sheet, profile buttons | ✅ L | |
| Cancel an outgoing request | — (no API or website control) | — | ❌ not an existing feature | |
| Friends list with online dots, search, remove (confirm) | `FriendsDrawer.vue`, `HomeFriends.vue` | Social → Friends | ✅ L | |
| Friendship state on profiles (add / sent / accept / remove) | `ProfileView.vue` | `ProfileView` | ✅ L | |
| Presence heartbeat every 45 s, on foreground and on network return; none in background | `FriendsDrawer.vue` (visibility-based) | `SocialProvider` | ✅ L | |
| People search (public profiles only) | `PeopleView.vue` | Social → Find Friends | ✅ L | |
| Throttles: 20 requests per window, 1 per pair per window | backend | shown as messages | ✅ L | |

## Community and shared decks (Phase 5)

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Newest public decks and title search (20 results) | `/community/decks` | Decks → Public Decks, Home | ✅ L | |
| Shared deck view (cards; no owner or IDs) | `SharedView.vue` | `shared/[token].tsx` | ✅ L | |
| Copy into my decks (private copy; deck, copy and photo limits) | `SharedView.vue` | `shared/[token].tsx` | ✅ L | |
| Study a shared deck: Classic practice (local, optional timer) | `SharedStudyView.vue`, `shared-practice.js` | `shared-practice/[token].tsx` | ✅ U | |
| Study a shared deck: Multiple-Choice (server session) | `/shared/decks/…/multiple-choice` | options sheet + MC screen | ✅ L (start and cancel) | |
| Share a deck or profile link | `CopyButton` | system share sheet | ✅ | |
| Open a shared link | browser URL | `queezo://` links and website paths (`/shared/`, `/u/`, `/rooms/`) routed; kept across sign-in; HTTPS Universal/App Links configured by `QUEEZO_LINK_DOMAIN` | ✅ U (scheme); ⛔ HTTPS links blocked on a domain and its `.well-known` files | |
| Visibility rules: private decks hidden, link revoked when made private | backend | unchanged | ✅ L | |

## Study Rooms (Phase 5)

| Feature | Website source | Mobile | Status | Device |
| --- | --- | --- | --- | --- |
| Create a room by inviting a friend (friends list, Home or a profile) | `HomeFriends.vue` | `inviteToRoom` | ✅ L | |
| Invitations: live list, accept/decline, prompt on arrival | `RoomInvitations.vue` | `SocialProvider`, Study Rooms, Home notifications, `InvitePrompt` | ✅ L | |
| Rejoin with a room code (members only, throttled misses) | `RoomEntry.vue` | Study Rooms | ✅ L | |
| Lobby: participants and connected / ready / spectating states, readiness count | `RoomView.vue` | `room/[id].tsx` | ✅ L U | |
| Host settings: deck (own + public), mode, 10–120 seconds, revision check; guests notified | `RoomView.vue` | `room/[id].tsx` | ✅ L | |
| Ready toggle (connected non-host players) and host Start with blocker reasons | `RoomView.vue` | `room/[id].tsx` | ✅ L U | |
| Invite friends from the room (paged, with statuses) | `RoomFriends.vue` | invite sheet | ✅ | |
| Preparing, countdown, waiting, question, reveal and results phases | `RoomView.vue` | `room/[id].tsx` | ✅ L | |
| Answer lock, server timer with clock offset, answered counts, reveal with responses | `RoomView.vue` | `room/[id].tsx` | ✅ L U | |
| Challenge leaderboard and scores; collaborative pause/resume (host) | `RoomView.vue` | `room/[id].tsx` | ✅ (pause not live-tested) | |
| Results with accuracy; host returns to the lobby | `RoomView.vue` | `room/[id].tsx` | ✅ | |
| Chat (500 chars, 5 per 10 s) | `RoomChat.vue` | chat sheet | ✅ L | |
| Chat sounds and mute | `RoomChat.vue` | chat pop (0.4 s throttle) with its own switch; no first-use prompt (native audio needs no unlock gesture) | ✅ | |
| Leave; a host leaving hands over or closes the room | `RoomView.vue` | leave dialog | ✅ L (host end only) | |
| Web, Android and iOS players in one room | — | ticket sockets + cookie sockets | ✅ L (app clients simulated in Node) | |
| Reconnect with backoff, background pause, network return, revocation | `RoomView.vue` (1.8 s retry) | `liveSocket.ts`, `useRoom.ts` | ✅ L U | |
| Room session history | — (not on the website) | — | n/a | |

## Native capabilities (Phase 6)

| Feature | Mobile | Status | Device |
| --- | --- | --- | --- |
| Pomodoro completion notification (backgrounded or closed), no duplicates, no extra activity credit | `PomodoroProvider` + `notifications/plan.ts` (one identifier per account) | ✅ U | |
| Deadline reminder notifications, reconciled; cancelled for completed/deleted; other accounts' cleared | `DeviceProvider` + `plan.ts` (`reconcile`) | ✅ U | |
| Room invitation push (closed or backgrounded app) | backend `push_tokens` + Expo Push; app registers per session | ✅ backend tested; ⛔ needs EAS project, FCM and APNs credentials | |
| Push token lifecycle | Server revocation cascades, expired sessions are excluded, successful registration moves the token, invalid tokens are pruned | ⚠️ Offline logout can leave generic alerts active | |
| Notification taps | User-scoped timer/deadline identifiers and current Study Rooms inbox, including legacy pushes | ✅ U routing only, device taps pending | |
| Permission denied / undetermined handled | Settings screen with "Allow" and "Open system settings" | ✅ | |
| Study sounds, chat pop, timer click, completion chime | `feedback.ts` (expo-audio, respects the silent switch) | ✅ | |
| Haptics for answers, locks, timer and saves; own switch | `feedback.ts` (expo-haptics) | ✅ | |
| Deep links: `queezo://` and website paths, signed-out deferral, not-found screen | `deepLinks.ts`, `app/_layout.tsx`, `+not-found.tsx` | ✅ U | |
| Universal Links / App Links | `app.config.ts` with `QUEEZO_LINK_DOMAIN`; templates in `NATIVE_SETUP.md` | ⛔ domain and `.well-known` files | |
| Device locale for dates; account 12H/24H for times | `deadlines/logic.ts` (`Intl`) | ✅ U | |
| WebSocket tickets redacted from server logs | backend `logging_filters.py` | ✅ (test + real uvicorn log) | |
| Development and preview build profiles | `eas.json`, `expo-dev-client` | ✅ config; ⛔ builds need an Expo account | |

## Live AI and multiplayer verification (Phase 6, Ollama `qwen3:1.7b`, disposable backend)

| Scenario | Result |
| --- | --- |
| Ollama distractor generation | ✅ 19 cached sets, all `source = ollama` |
| Personal Multiple-Choice: preparation, start, answers, server grading, history | ✅ |
| Cancellation | ✅ |
| Interrupted preparation (server restarted) → retry → completion | ✅ (attempt 2) |
| Shared-deck Multiple-Choice by another account; owner cannot read it | ✅ |
| Room preparation with Ollama (5 questions) | ✅ |
| Host pause/resume (guest refused), paused review does not advance | ✅ |
| Reconnection after background/foreground, same session | ✅ |
| Host handover when the host leaves | ✅ |
| Revocation: logout ends the app socket and room access | ✅ |
| Web (cookie) and app (Bearer) players in one room | ✅ |

## Data placement (unchanged by mobile)

| Data | Where it lives | Mobile behaviour |
| --- | --- | --- |
| Decks, cards, sessions, schedule, deadlines, reminder preferences, 12H/24H, activity days, profile | Server (SQLite) | Same APIs; shared with the website |
| Pomodoro timer, tasks and settings | Device, per account | AsyncStorage, not shared with the website (same as one browser vs another) |
| Classic time limit for a session | Device | AsyncStorage per account and session |
| Card drafts | Device | AsyncStorage per account, deck and card |
| Deadline List/Calendar choice | Device | AsyncStorage per account |
| GWA inputs | Not stored | Not stored |

## Phases 7 and 8

See [mobile review and verification](PHASE_7_8.md). The compact Home, Decks, Tools, Social and Profile
tabs remain in place. Shared controls, safe areas, modal scrolling, reminders and room recovery have
cloud coverage. Physical-device sign-off is open. Phase 6 live Ollama results are historical.

Next, follow [native setup](NATIVE_SETUP.md) for development builds and run the device matrix in the
phase report before distribution.

## Phase 9 release readiness

The [Phase 9 report](PHASE_9.md) records production gateway rehearsal, Android-first build checks
and remaining device verification.
