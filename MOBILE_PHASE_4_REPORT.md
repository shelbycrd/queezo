# Mobile Phase 4 report: application and academic feature parity

Scope: the Expo app in `mobile/`. **The backend, database schema and website were not changed.** Nothing was
committed or pushed. No Social features, Study Rooms, WebSocket authentication, offline write sync, push
notifications or paid services were added. No device, emulator or simulator was run (see section 9).

The living checklist is [docs/mobile/FEATURE_PARITY.md](docs/mobile/FEATURE_PARITY.md). It lists every
academic feature found in the website source with its mobile status.

## 1. Implementation summary

- **Navigation:** five permanent bottom tabs (Home, Flashcards, Tools, Social, Profile). Tools and study
  flows are pushed on a stack above the tabs; editors open as modals.
- **Home:** greeting, logo and avatar, study streak with the 7-day strip, deck and card counts, in-app
  deadline reminders (dismissable), shortcuts, a running-Pomodoro banner, today's classes with Now / Up Next,
  and upcoming deadlines with totals. All data comes from the live APIs.
- **Flashcards:** deck list (search, sort, create), deck screen (visibility, share link, rename, delete,
  previous session, card search/order/paging, bulk select/move/delete), card editor (text, one photo,
  drafts), JSON import (paste or file), Classic study, summary, Multiple-Choice study.
- **GWA, Pomodoro, Class Schedule, Deadline Tracker:** full screens matching the website's rules (section 3).
- **Profile:** identity, bio and interests (read-only), personal data export through the share sheet, and
  sign out with confirmation.
- **Social:** a labelled placeholder.

Method per milestone: inspect the website and backend source, port the pure logic to TypeScript, build the
screens on the Phase 3 design system, run the checks, and compare against the website. A subset of the
website's unit tests was mirrored as Jest tests, and the main write paths of each tool were exercised against
a disposable backend (Multiple-Choice answering excepted; it needs Ollama).

## 2. Architecture decisions

- **Ported, not reinvented, client logic.** These files are TypeScript ports, each with a header saying so
  and asking that the two be kept in step:
  - `features/schedule/logic.ts` ← `services/schedule.js`
  - `features/deadlines/logic.ts` ← `services/deadlines.js`
  - `features/pomodoro/core.ts` ← `js/pomodoro-core.js`
  - `features/study/multipleChoice.ts` ← `js/multiple-choice-session.js`
  - `features/flashcards/logic.ts` ← `card-import.js`, `bulk-cards.js` and `study-options.js`
  - `features/gwa/logic.ts` ← `gwa-input.js`
  - `features/flashcards/drafts.ts` ← `drafts.js`

  Not ported, because mobile does not use them: `selectPhase` (no manual mode picker on either client's
  timer UI), `clockDialValue` (no clock dial), `isJsonFile` (inlined in the import screen) and
  `upcomingDeadlines` (Home uses the server's `status=active&limit=4` ordering instead).

  The server stays authoritative: grading, scheduling, distractors, GWA maths and limits are never
  duplicated on the client.
- **One data layer.** `src/api/hooks.ts` defines query keys that all start with a domain and the user id, so
  one account's cache can never serve another. Writes invalidate whole domains (decks + dashboard, schedule,
  deadlines). Schedule writes adopt the snapshot the server returns. The API client gained `put`, `patch`,
  `delete` and `baseUrl`; Bearer auth, the stale-session guard and error envelopes are unchanged.
- **Pomodoro.** `PomodoroProvider` keeps the website's per-device, account-scoped model in AsyncStorage
  (`queezo.pomodoro.v1.user.<id>`):
  - It is deadline-based, so time keeps counting in the background, and a finished interval is credited on
    return, like a hidden browser tab.
  - Each finished study interval POSTs `/api/activity/pomodoro`.
  - Sign-out pauses and saves the timer.
  - Consumers re-render once per displayed second.
- **Device-local data stays device-local:** Pomodoro, Classic time limits, card drafts and the deadline
  List/Calendar choice. These mirror the website's localStorage and sessionStorage uses.
- **Touch adaptations:**
  - The timetable becomes stacked day cards.
  - The clock-dial picker becomes typed time with AM/PM.
  - Selects become bottom-sheet pickers.
  - The deadline date gets a calendar picker.
  - Copy buttons become the system share sheet.
  - `window.prompt` and `window.confirm` become sheets and dialogs.
- **Shared components added** to the design system: `Controls.tsx` (`SegmentedControl`, `Chip`,
  `ChipRow`, `ProgressBar`, `SelectField`, `OptionSheet`, `Stat`/`StatGrid`, `SectionTitle`,
  `ToggleRow`), `Pickers.tsx` (`Avatar`, `MonthCalendar`, `TimeField`) and `CardContent`. `BottomSheet` is
  now keyboard-aware. Subject tones were added to the theme from the website CSS.

## 3. Feature parity results

Summary per application. Row-level detail is in `FEATURE_PARITY.md`.

| Application | Result | Differences from the website |
| --- | --- | --- |
| Home dashboard | Parity for every academic widget | Explore Public Decks and the Friends widget deferred to Social; the deadline mini-calendar is in the Deadline Tracker instead |
| Flashcards | Parity for decks, cards, photos, drafts, bulk, import, both study modes and AI distractors (server) | Shared/public deck study and copy deferred to Social; no sounds or keyboard shortcuts; photos are downscaled before upload (see 7) |
| GWA Calculator | Parity, including shorthand, validation and service result | "Copy result" is "Share result" |
| Pomodoro | Parity for cycle, controls, settings, tasks, persistence, activity reporting and backgrounding | No timer sound; no system notification while the app is closed (Native Capabilities phase) |
| Class Schedule | Parity for subjects, meetings, colors, 12H/24H, overlaps, live state, clear, history and restore | Vertical timetable; typed time entry instead of the clock dial |
| Deadline Tracker | Parity for CRUD, types, priorities, statuses, subjects, due times and zones, reminders and preferences, list/calendar, filters, history, totals and urgency | No unsaved-changes prompt on the editor; reminders are in-app only, as on the website (native notifications deferred) |

## 4. Dependencies added

All are installed with `npx expo install`, so the versions match SDK 58. Expo Doctor reports 20/20.

| Package | Why |
| --- | --- |
| `@react-native-async-storage/async-storage` 2.2.0 | Per-device Pomodoro, drafts, Classic timing, view choice |
| `expo-image-picker` ~58.0.10 | Card photos (library only; camera and microphone permissions disabled in `app.json`) |
| `expo-image-manipulator` ~58.0.16 | Resize and re-encode photos to fit the server's 1.5 MiB limit |
| `expo-file-system` ~58.0.15 | Read an import `.json` file; write the export file for sharing |
| `expo-sharing` ~58.0.24 | Share sheet for data exports |

`expo-document-picker` was installed and then removed, because `expo-file-system` already provides a file
picker. Bottom tabs come from `expo-router/js-tabs`, which is bundled, so no navigation package was added.

## 5. Files

**Created**
- Routes in `mobile/app/(app)/`: `(tabs)/_layout.tsx`, `(tabs)/index.tsx`, `(tabs)/flashcards.tsx`,
  `(tabs)/tools.tsx`, `(tabs)/social.tsx`, `(tabs)/profile.tsx`, `deck/[id].tsx`, `card-editor.tsx`,
  `deck-import.tsx`, `study/[id].tsx`, `summary/[id].tsx`, `multiple-choice/[id].tsx`, `gwa.tsx`,
  `pomodoro.tsx`, `schedule.tsx`, `schedule-subject.tsx`, `schedule-history.tsx`, `deadlines.tsx`,
  `deadline-editor.tsx`, `deadline-preferences.tsx`.
- Logic and data in `mobile/src/`: `api/hooks.ts`, `hooks/useNow.ts`, and in `features/`:
  - `home/logic.ts`
  - `flashcards/{logic,api,drafts,pickPhoto}.ts`
  - `study/{multipleChoice,timing}.ts`, `study/StudyOptionsSheet.tsx`
  - `gwa/logic.ts`
  - `pomodoro/core.ts`, `pomodoro/PomodoroProvider.tsx`
  - `schedule/{logic,api}.ts`, `schedule/ScheduleDay.tsx`
  - `deadlines/{logic,api,viewMode}.ts`, `deadlines/DeadlineRow.tsx`
  - `profile/exportData.ts`
- Components: `mobile/src/components/{Controls,Pickers,CardContent}.tsx`.
- Tests:
  - `src/features/{schedule,deadlines,pomodoro,flashcards,gwa,study}/__tests__/*.test.ts`
  - `src/api/__tests__/live.phase4.test.ts` (live, opt-in)
  - `mobile/jest.setup.js`
- Docs: `docs/mobile/FEATURE_PARITY.md`, this report; a short "Mobile client" section in
  `docs/architecture/02-architecture-and-components.md`.

**Modified:**
- `mobile/app/(app)/_layout.tsx` (stack with the Pomodoro provider)
- `mobile/src/api/client.ts` (PUT/PATCH/DELETE, `baseUrl`)
- `mobile/src/features/decks/api.ts` (shared keys)
- `mobile/src/components/{BottomSheet,index}.ts(x)`
- `mobile/src/theme/{colors,index}.ts`
- `mobile/app.json` (image-picker plugin)
- `mobile/package.json` and lockfile (dependencies; Jest `setupFiles`)

**Deleted:** `mobile/app/(app)/index.tsx` and `decks.tsx`, the temporary Phase 2/3 screens. Home moved to
the tabs. Sign-out with confirmation and the revoke-failed notice moved to Profile.

## 6. Test results (commands actually run, in `mobile/`)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | passes, no errors |
| `npm test` | **9 suites, 89 tests passed**: the 36 Phase 2 tests plus 53 new ones, mostly mirroring a subset of `frontend/tests/` (schedule, deadlines, Pomodoro, card import and study options, GWA input, Multiple-Choice controller) |
| `npx expo-doctor` | 20/20 checks passed |
| `npx expo export --platform android --platform ios` (placeholder `EXPO_PUBLIC_API_URL`) | both Hermes bundles built (3.7 MB each); output deleted |
| Live smoke test (`live.phase4.test.ts`, see below) | **6 of 6 passed** |

The live smoke test ran against a **disposable** container. Setup:
- Built from the working tree.
- Temporary SQLite file at `/tmp/p4.db`.
- Backend on `127.0.0.1:18765`; GWA service on `18766` in the same container.
- Synthetic account with a random, never-printed password.
- The container and image were removed afterwards. No existing database or Docker volume was touched.

It exercises with the mobile API client and the ported logic:
- deck create/rename/visibility/delete
- card create with a photo, edit, single-card delete
- JSON import, with a duplicate import refused (409)
- bulk move and bulk delete; dashboard counts
- Classic study to completion: the answer is withheld until reveal; summary and session history; a second session exited early
- Multiple-Choice start (timed), status and cancel; MC history
- schedule create with an overlap warning, edit with a kept meeting ID, 24H preference, clear, history and restore, class delete
- deadlines: create with custom reminders, list, subject/type/priority filters, calendar, complete, the locked due date (422), completed history, reopen, preferences, a delivered reminder and its dismissal, summary, delete
- the Pomodoro activity POST, `/profiles/me`, export summary and `data.json` download
- the GWA calculation (1.38, Second Honor)

To rerun it:

```bash
LIVE_API_URL=http://localhost:18765 LIVE_GWA_URL=http://localhost:18766 npx jest --testPathIgnorePatterns node_modules --testPathPatterns live.phase4
```

**Not exercised live:** the Multiple-Choice `/start`, `/question`, `/answer`, `/retry` and `/continue` calls and
server grading (they need prepared questions, so Ollama). They are covered only by the controller unit tests
with a fake server. Also not exercised live: the other two Completed History sorts and `GET` of reminder
preferences.

**Not run:**
- backend and website test suites: no shared code changed
- live Ollama: Multiple-Choice preparation was only started and cancelled; no AI distractors were generated
- any device, emulator or simulator

## 7. Known issues, blockers and incomplete features

- **No physical-device verification.** Layout, keyboard behaviour (including the new keyboard-aware bottom
  sheet on Android), safe areas, photo picking and resizing, share sheets, file picking, avatar SVG loading,
  backgrounding and font scaling are unchecked on screen.
- **Photos are always re-encoded as JPEG**, at most 1600 px on the longest edge, so PNG transparency is
  lost. The website uploads the original file when it is under 1.5 MB.
- **Deferred to Social:** Explore Public Decks, shared-deck view, study and copy, friends, profile editing,
  avatar change, achievements, Study Rooms.
- **Deferred to Native Capabilities:**
  - Pomodoro system notifications while the app is closed, and timer and answer sounds (vibration only now).
  - Native deadline reminder notifications. Reminders are in-app on Home, polled every 60 seconds while
    the app is open, the same model as the website bell.
- **Minor differences:**
  - No unsaved-changes prompt when leaving the deadline or class editors.
  - No keyboard shortcuts.
  - Dates use a fixed "Dec 2, 2026" format rather than the device locale.
  - The Home deadline mini-calendar lives in the Deadline Tracker.
- **The ngrok free tier** may need an `ngrok-skip-browser-warning` header for some requests (unconfirmed,
  carried over from Phase 3).
- No known critical bugs or broken navigation paths from the automated checks. Navigation was not clicked
  through on a device.

## 8. Readiness for Phase 5

Ready to start Social once the manual checks below pass. These are already in place: tabs, the data layer
and user-scoped cache keys, the design system, the share sheet, and `Avatar` with the website assets. The
Social tab placeholder and the Profile "More" card mark where Social work plugs in.

## 9. Manual verification (Android and iOS)

Run the backend through ngrok (`docs/MOBILE_DEV_NETWORKING.md`), set `EXPO_PUBLIC_API_URL`, then
`npx expo start --clear` and open the app in Expo Go on one Android phone and one iPhone. Use a test account
that also signs in on the website.

1. **Auth:**
   - Sign in, kill and reopen the app; you stay signed in.
   - Sign out from Profile; the confirmation appears and you return to sign-in.
2. **Tabs:** every tab opens, and the Android back button and iOS swipe-back return from pushed screens.
3. **Home:**
   - The streak, counts, today's classes and deadlines match the website.
   - Pull to refresh works.
   - A reminder can be dismissed, and is then gone on the website bell too.
4. **Flashcards:**
   - Create a deck, add cards with the keyboard open (fields stay visible), and add a large camera-roll
     photo; it should upload.
   - Edit and delete cards.
   - Leave and reopen the editor; the draft restore is offered.
   - Import the sample JSON and a `.json` file.
   - Bulk move and delete.
   - Change visibility and share the link.
   - Refresh the website and confirm every change.
5. **Classic:**
   - Study with no time limit to completion, then check the summary.
   - Repeat with a 5-second question timer (the answer reveals) and a 1-minute deck timer (the session ends).
6. **Multiple-Choice:**
   - With Ollama running, start a session and wait for preparation.
   - Answer wrong once (the option is eliminated), then answer right.
   - Time a session per question and switch apps mid-question; on return the clock and skipped question are
     correct.
7. **GWA:**
   - Enter 3 courses, use the "175" shorthand, and see validation errors for 0 units and grade 6.
   - Calculate; the result matches the website for the same inputs.
   - Share the result.
8. **Pomodoro:**
   - Set study to 0.1 minutes, start, background the app for 10 seconds, and return. The interval is
     credited, the alert shows, and the website streak updates.
   - Add tasks; check auto-advance.
   - Sign out and in again; the timer is paused and kept.
9. **Schedule:**
   - Add a class on two days in 12H, switch to 24H (the values are kept), and add an overlapping class (the
     warning shows).
   - Clear the schedule, restore it from history, and compare with the website.
10. **Deadlines:**
    - Add a deadline with custom reminders and a subject, then complete and reopen it.
    - Switch to Calendar view, filter, and check Completed History.
    - Change reminder preferences.
    - Compare with the website.
11. **Profile:** export the JSON and one CSV; the share sheet opens with a non-empty file.
12. **Accessibility:**
    - Set the system font size to the largest setting and repeat steps 3, 4 and 8; text should not overlap
      or clip.
    - Turn on TalkBack/VoiceOver and confirm buttons, tabs and timers are announced.
