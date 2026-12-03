# Mobile Phase 6 report: native capabilities and final functional parity

Status legend in this report and in [docs/mobile/FEATURE_PARITY.md](docs/mobile/FEATURE_PARITY.md):

| Status | Meaning |
| --- | --- |
| **Implemented** | In code, type-checked and bundled |
| **Automatically verified** | Unit, backend or live integration tests pass |
| **Physically verified** | Tested on a real Android or iOS device. **Nothing is physically verified in this phase**: no device, emulator or simulator was run |
| **Externally blocked** | Implemented locally, but needs an account, credential or domain that only the owner can provide |

Nothing was committed, pushed, built on EAS or published.

## 1. Implementation summary

- **Local notifications.**
  - Pomodoro: one scheduled notification per running interval, carrying the same title and text as the
    in-app alert.
  - Deadline reminders: mirror each deadline's reminder settings and are reconciled with server data on
    launch, foreground and every data change.
- **Remote push for room invitations.** A new backend `push_tokens` table (schema V11) stores one Expo token
  per app session. Invitations go out through the Expo Push Service, which is off unless enabled. The app
  registers the token, unregisters it on sign-out, and opens the room when a notification is tapped.
- **Sounds and haptics.** Every website sound is reproduced from the same tone recipes, plus a Pomodoro
  completion chime and haptics. Sound, chat-sound, haptic and per-type notification switches are stored per
  account on the device.
- **Deep linking.**
  - `queezo://` links and the website's own paths (`/shared/`, `/u/`, `/rooms/`, `/deck/`, tools) are routed.
  - A link opened while signed out is opened after sign-in.
  - Invalid links show a not-found screen.
  - Universal Links and App Links are configured from an environment variable.
- **Gaps closed from earlier phases:**
  - Photos keep their original format and PNG transparency when within limits. The type is read from the
    first bytes. Larger PNG/WebP files try lossless PNG at shrinking sizes, then JPEG, so transparency goes
    only when no PNG fits.
  - Unsaved-changes prompts in the card, deadline and class editors.
  - Device-locale dates.
  - Global search with recent visits.
  - A settings screen for sound and notifications.
- **Security and reliability:**
  - WebSocket tickets are redacted from server logs.
  - Sign-out clears scheduled notifications, releases audio players and unregisters the push token while the
    session is still valid.
  - Notification taps can open only known in-app routes.
- **Build preparation:** `expo-dev-client`, `eas.json` (development, simulator, preview and production
  profiles), `app.config.ts`, native plugins and permissions, and `docs/mobile/NATIVE_SETUP.md`.
- **Live verification with Ollama:** all requested AI and multiplayer scenarios pass against a disposable
  backend (section 8).

## 2. Final functional parity matrix

| Website area | Mobile result | Platform-specific differences (justified) |
| --- | --- | --- |
| Auth and session | Parity | Bearer sessions in SecureStore instead of cookies |
| Home dashboard | Parity | The deadline mini calendar is in the Deadline Tracker; there is a search button in the header |
| Flashcards and both study modes | Parity, including photo formats | No keyboard shortcuts (touch UI) |
| GWA | Parity | "Copy result" uses the share sheet |
| Pomodoro | Parity, plus closed-app notifications and a completion chime | — |
| Class Schedule | Parity | Typed time entry instead of the clock dial; vertical timetable |
| Deadline Tracker | Parity, plus phone notifications | — |
| Profiles, achievements, account | Parity | — |
| Friends and presence | Parity | Presence pauses in the background (a mobile OS restriction) |
| Community and shared decks | Parity | HTTPS links open the app only after domain setup (externally blocked) |
| Study Rooms | Parity, plus invitation push | Push needs credentials (externally blocked) |
| Global search and recent visits | Parity | — |
| Sound setting | Parity, plus haptics and notification switches | No chat "enable sounds" prompt; native audio needs no unlock gesture |
| Changelog menu, keyboard-shortcuts dialog | Not reproduced | Desktop browser UI |
| Admin Console | Not reproduced | Operator-only and server-local by design |
| Cancel a sent friend request | Not built | Not a website or API feature |

The row-by-row list with test status is in `docs/mobile/FEATURE_PARITY.md`.

## 3. Native notification architecture

| Kind | Source | Scheduling and safety |
| --- | --- | --- |
| Pomodoro | Device (local) | Identifier `pomodoro:<userId>`. Cancelled and rescheduled after every timer action (start, pause, reset, skip, settings change, completion), so there is never more than one. The text comes from advancing a *copy* of the timer, so the real timer never moves early and is never credited twice. The study-day POST still happens once, when the app next runs and credits the interval. In the foreground the app shows its own alert and the OS banner is suppressed. |
| Deadline reminders | Device (local), mirroring server settings | Every active deadline (up to 100, soonest first) plus the account defaults go to `planDeadlines`: custom offsets, otherwise the defaults when enabled, never for completed deadlines or past times. The soonest 48 are kept, because iOS allows 64 pending. `reconcile` keeps unchanged reminders, replaces moved ones, and cancels completed or deleted ones and anything left by another account. It runs on launch, foreground, data changes, preference changes and permission changes. The server's in-app reminders (Home, website bell) remain the record of delivery. |
| Room invitations | Server (remote push) | `PUT /api/push/token` (app sessions only; validated Expo token format). One row per session, with `ON DELETE CASCADE` from `auth_sessions`, so logout, password change and expiry remove it. A token moves when the device signs in to another account. The app also unregisters before sign-out, which covers an offline logout. Sending happens in a background task after commit, at most 100 tokens per request, and `DeviceNotRegistered` tokens are deleted. **Off unless `EXPO_PUSH_ENABLED=true`.** Receipts are not polled. The payload carries `room_id`, the code and `queezo://room/<id>`; opening it goes through the room screen, which re-checks membership. |

- **Permissions** are requested when the user enables a setting or first starts the Pomodoro. Denied and
  undetermined states are shown in Settings, with "Open system settings".
- **Android channels:** `pomodoro`, `deadlines`, `room-invites`.
- **Taps** route only through an allow-list (`notificationPath`); cold-start responses are handled once.

## 4. Sound and haptic implementation

The website synthesizes most sounds with Web Audio. `mobile/scripts/generate-sounds.py` renders the same
notes, waveforms, envelopes and relative gains into WAV files. The Pomodoro click reuses the website's
`creamy-keyboard.mp3`.

| Sound | Where | Website equivalent |
| --- | --- | --- |
| page-turn | New card saved | `playPageTurn` |
| correct / wrong | Multiple-Choice answers, room reveal | `playAnswerSound` |
| lock | Room answer locked | `playRoomLockSound` |
| chat-pop | Others' messages in a room (0.4 s throttle) | `playChatPop` |
| timer-press | Pomodoro start/pause | `playTimerPress` |
| complete | Pomodoro phase finished (foreground) | none (app addition) |

`feedback.ts` behaviour:
- Plays through `expo-audio`, with `playsInSilentMode: false` (respects the iOS silent switch) and
  `mixWithOthers`.
- Creates players lazily, reuses them, and releases them on sign-out.
- Haptics (`expo-haptics`): success/error for answers, selection for locks, light for saves and the timer
  button, success for timer completion.
- Each family has its own switch: sounds, chat sounds, haptics.
- Failures never block an action.

## 5. Deep linking configuration

- **Scheme:** `queezo` (existing).
- **Accepted paths** (`src/features/links/deepLinks.ts`): `/shared/<token>`, `/u/<username>` or
  `/user/<username>`, `/room/<uuid>` or `/rooms/<uuid>`, `/deck/<id>`, `/pomodoro`, `/deadlines`,
  `/schedule`, `/gwa`, `/flashcards`, `/social`, `/search`. Everything else is rejected, or lands on
  `+not-found`.
- **Alias routes:** `app/(app)/u/[username]` and `app/(app)/rooms/[id]` match the website's URLs.
- **Signed out:** the link is held in memory and opened after sign-in.
- **Inaccessible resources:** private decks, non-member rooms and private profiles show the server's 404 on
  the destination screen.
- **Universal Links / App Links:** setting `QUEEZO_LINK_DOMAIN` adds `applinks:<domain>` and `autoVerify`
  intent filters for `/shared/`, `/u/` and `/rooms/`. `NATIVE_SETUP.md` has the AASA and assetlinks
  templates and the device checks. **Not verified**: there is no domain, the files are not served, and no
  device was tested.

## 6. Backend and mobile changes

**Backend (additive):**

| File | Change |
| --- | --- |
| `app/models.py`, `app/database.py` | `PushToken` and schema **V11** (new table via the existing migration path, behind the verified pre-migration backup; V10 databases upgrade) |
| `app/services/push.py` (new) | Expo Push sender, env-gated, removes stale tokens, never logs tokens |
| `app/routers/push.py` (new) | `PUT` and `DELETE /api/push/token`, app sessions only |
| `app/routers/study_rooms.py` | Invitation push tasks after room create and invite, scheduled only when push is enabled (so the default path matches Phase 5); the ticket-refusal log line from Phase 5 |
| `app/logging_filters.py` (new), `app/main.py` | Ticket redaction on the uvicorn loggers; push router |
| `tests/test_push.py` (new); `tests/test_socket_tickets.py` | 5 push, migration and redaction tests; Phase 5's two extra ticket tests |
| `compose.yaml`, `.env.example` | `EXPO_PUSH_ENABLED` (default false) and `EXPO_ACCESS_TOKEN` passed through |
| `docs/architecture/06-…md` | Push and redaction documented |

The website is unchanged.

**Mobile:**
- **New:**
  - `src/features/notifications/{plan,native}.ts`
  - `src/features/settings/{preferences,feedback}.ts`, `src/features/settings/DeviceProvider.tsx`
  - `src/features/links/deepLinks.ts`, `src/features/search/logic.ts`
  - `src/features/flashcards/photoPlan.ts`, `src/hooks/useUnsavedChanges.ts`
  - Routes: `app/(app)/settings.tsx`, `app/(app)/search.tsx`, `app/(app)/u/[username].tsx`,
    `app/(app)/rooms/[id].tsx`, `app/+not-found.tsx`
  - `assets/sounds/*`, `scripts/generate-sounds.py`
  - `app.config.ts`, `eas.json`
  - Tests: `src/features/notifications/__tests__/phase6.test.ts`, `src/api/__tests__/live.phase6.test.ts`
- **Modified:**
  - `app/_layout.tsx`: deep-link deferral.
  - `app/(app)/_layout.tsx`: `DeviceProvider` and the new routes.
  - `PomodoroProvider.tsx`: notifications and sounds.
  - Pomodoro, card editor, deadline editor, class editor, Multiple-Choice and room screens: sounds, haptics
    and unsaved-changes prompts.
  - Profile tab: Settings and Search links; the push token is unregistered before sign-out.
  - Deck, shared deck and profile screens: recent visits.
  - Home: search button.
  - `pickPhoto.ts`; `deadlines/logic.ts` (locale).
  - Reminder text that previously promised notifications "in a later update".
  - `app.json`: plugins and permissions.
  - `package.json`.
- **Docs:** `docs/mobile/NATIVE_SETUP.md` (new), `docs/mobile/FEATURE_PARITY.md`, this report.

## 7. Dependencies added (all via `npx expo install`, SDK 58)

| Package | Why |
| --- | --- |
| `expo-notifications` | Local notifications, push token, channels, taps |
| `expo-audio` (+ peer `expo-asset`) | Study sounds |
| `expo-haptics` | Haptic feedback |
| `expo-device` | Physical-device check before requesting a push token |
| `expo-dev-client` | Development builds |

## 8. Test results (commands actually run)

| Command | Result |
| --- | --- |
| Mobile `npx tsc --noEmit` | passes |
| Mobile `npm test` | **12 suites, 114 tests passed** (11 new: notification planning, reconciliation, tap routing, deep links, photo plan, byte sniffing and base64, preferences, search) |
| Mobile `npx expo-doctor` | **19/20**. Remaining: patch mismatches (`expo` 58.1.0 vs ~58.1.1, `expo-file-system`, `expo-router`). `npx expo install --fix` fails because npm cannot resolve `@babel/helper-plugin-utils@^7.29.17` from the registry |
| Mobile `npx expo export --platform android --platform ios` | both bundles built (4 MB); all 7 sound assets bundled |
| Backend full suite (`python -m pytest tests` in a throwaway container), final code | **745 passed, 1 skipped**. An earlier full run had 1 intermittent failure (see section 11); the next two full runs passed |
| Schema V11 migration on a **copy of the real database** (read-only SQLite backup from the running backend, migrated in a throwaway container, then deleted) | pre-migration backup verified; version 10 → 11; 36 → 37 tables (`push_tokens`); all 1,144 rows unchanged |
| Website `npm test` | 156 passed |
| **Live Ollama test** `live.phase6.test.ts` against a disposable backend wired to local Ollama (`qwen3:1.7b`) | **4 of 4 passed** |

**Live Ollama results:**
- **Personal Multiple-Choice:** preparation, start, every question answered, server grading consistent,
  history recorded.
- **Cancel, and recovery:** cancel works. When the container was restarted during preparation, the session
  failed as interrupted, was retried (attempt 2) and completed.
- **Shared-deck Multiple-Choice** by another account: no deck ID exposed, and the owner cannot read the
  session.
- **Room** with two app players and one web player:
  - Ollama prepared all 5 questions, and everyone's answers were graded at reveal.
  - Host pause and resume work; a guest is refused, and a paused review does not advance.
  - The app reconnected after going to the background and returning, onto the same session.
  - Host handover: when the host leaves, the earliest member becomes host with the session intact.
  - Revocation: logout ends the app socket and room access.
- **Database checks afterwards** (the test's own retry check runs only if the server offers a second attempt; a live
  elimination is not claimed):
  - All 19 distractor cache entries have source `ollama` (no fallback).
  - No question failures.
  - Real uvicorn handshake lines show `ticket=[redacted]`.
- **Distractor quality:** one generated distractor was poor ("Assad" for Egypt's capital). That is model
  output, not app behaviour.

**Schema upgrade:** the real `queezo_data` volume will migrate from V10 to V11 on the next
`docker compose up --build backend`. That upgrade was tested only on a copy, as above.

**Not covered automatically:**
- Actual notification delivery, sound playback and haptics on devices.
- The photo picker and image manipulator on devices.
- Expo push delivery (needs credentials).
- HTTPS app links.

## 9. Development build instructions

See `docs/mobile/NATIVE_SETUP.md`. In short (all on Windows):

```powershell
npm install -g eas-cli
eas login
eas init
```

Then build:
- Android: `eas build --profile development --platform android`, or locally with Android Studio:
  `npx expo run:android`.
- iOS (cloud only from Windows): `eas build --profile development --platform ios`.

Then run `npx expo start --dev-client`. Expo Go still works for everything except remote push.

## 10. Required external configuration (not done; needs the owner)

| Item | Needed for |
| --- | --- |
| Expo account and `eas init` (sets `EAS_PROJECT_ID`) | Dev builds; push tokens |
| Firebase project and FCM v1 service-account key via `eas credentials` | Android push |
| Apple Developer Program membership (paid) and APNs key via `eas credentials` | iOS device builds and push |
| `EXPO_PUSH_ENABLED=true` (and optionally `EXPO_ACCESS_TOKEN`) on the server | Sending invitation pushes |
| A production domain serving `/.well-known/apple-app-site-association` and `assetlinks.json`, plus a `QUEEZO_LINK_DOMAIN` build | HTTPS Universal Links / App Links |

## 11. Remaining bugs, blockers and manual verification

**Blockers:** the external items in section 10.

**Known limits:**
- Deadline notifications cover the first 100 active deadlines (soonest first, at most 48 scheduled).
- Push receipts are not polled.
- Push payloads for an old account may still arrive if a sign-out happened offline *and* the token
  unregistration failed. The server deletes the token as soon as the device signs in again.
- One backend test (`test_initial_invite_pushes_and_resynchronizes_without_duplicates`) failed once in a full
  run with a `CancelledError` inside the test client's WebSocket. It then passed in 3 isolated runs, 2 runs
  of the room/ticket/push files, and 2 further full-suite runs (one of them after push tasks were limited to
  `EXPO_PUSH_ENABLED=true`). The cause was not identified; treat it as intermittent and watch for recurrence.
- The Expo patch-version mismatch (section 8).

**Manual checks on one Android phone and one iPhone, with development builds:**
1. **Pomodoro:**
   - Set study to 0.2 minutes, start, lock the phone; the notification arrives with the alert text.
   - Pause before the end: no notification. Resume: one notification.
   - Kill the app before the end: the notification arrives. Reopen: credited once, one study day.
2. **Deadlines:**
   - Create a deadline due in 3 minutes with a custom reminder of 1 minute; the notification arrives.
   - Edit the time: the old reminder is gone. Complete it: no reminder.
   - Sign out: nothing fires.
3. **Push** (after section 10):
   - Close the app; invite this user from the website. The push arrives; tapping it opens the room.
   - Sign out on the phone, then invite again: no push.
4. **Sounds and haptics:**
   - Each sound at its trigger.
   - The silent switch mutes them on iOS.
   - The switches in Sounds & notifications work.
5. **Links:**
   - `npx uri-scheme open "queezo://shared/<token>"` while signed out → sign in → the deck opens.
   - A bad link → the not-found screen.
   - After domain setup, the HTTPS links as in `NATIVE_SETUP.md`.
6. **Photos:**
   - A small transparent PNG keeps its transparency.
   - A large phone photo uploads.
   - An iPhone HEIC uploads as JPEG.
7. **Editors:** change a field and press back → "Discard changes?".
8. **Locale:** set the device to another language and region; dates follow it, and times follow the 12H/24H
   setting.

## 12. Readiness for Phase 7 (UI/UX redesign and polish)

Ready. Every website function has a mobile equivalent or a documented platform difference. The native
capabilities are implemented, and their external setup is documented. The design system from Phase 3 is
still the single styling layer, so Phase 7 can restyle without touching feature logic.
