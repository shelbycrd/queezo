# Mobile Phase 5 report: social, profiles and multiplayer parity

Scope: social, community, profile, account and Study Room parity for the Expo app in `mobile/`, plus one
additive backend change: WebSocket tickets for native clients. The database schema is unchanged and nothing
was committed or pushed. No push notifications or offline write sync were added. **No device, emulator or
simulator was run.** App behaviour against the real server was checked with Node-based integration tests
that use the app's own API and socket code (section 7).

The row-by-row checklist is [docs/mobile/FEATURE_PARITY.md](docs/mobile/FEATURE_PARITY.md).

## 1. Implementation summary

- **Profiles and account:** own and other users' profiles, editing (display name with its 14-day lock, bio,
  interests, avatar with its hourly limit, visibility, featured deck), profile reports, share link, account
  settings with password change (which signs out every session), and the data export from Phase 4.
- **Achievements:** a full list with progress for the owner and earned-only names for visitors. The app
  never awards achievements; it only shows what `/api/profiles/*` returns.
- **Friends:** send, accept and decline requests, the friends list with online dots, remove, profile
  navigation, and people search. Presence is a heartbeat every 45 s while the app is in the foreground, on
  return to the foreground and when the network comes back.
- **Community:** newest public decks and title search, shared deck view, copy to my decks, shared Classic
  practice (local, as on the website), shared Multiple-Choice (server session), share links, and opening a
  pasted shared link.
- **Study Rooms:** create (by inviting a friend), invitations (live, popup, accept/decline), rejoin by code,
  lobby, host settings, ready/start, every session phase, answers, timers, reveal, leaderboard, results,
  pause/resume, chat, invite-from-room, leave/handover/close, and reconnect handling.
- **Navigation:** the Social tab (Friends, Rooms, Decks, People) with a badge for invitations and requests;
  on Home, room invitations, a friends widget and Explore Public Decks; and an app-wide invitation prompt.

## 2. WebSocket authentication architecture

**Evaluation.**
- Browsers authenticate both room sockets (`/api/rooms/{id}/live`, `/api/rooms/notifications/live`) with the
  session cookie plus a trusted `Origin`.
- React Native's `WebSocket` does accept custom headers through a non-standard third argument on Android and
  iOS. I could not verify on devices that an `Authorization` header survives the handshake on both platforms.
- Sending the session token in a header would also have needed a second server auth path for sockets.
- So, as the brief allows, I implemented **short-lived, single-use tickets**.

**Flow.**
1. The app calls `POST /api/rooms/live-ticket` with its Bearer header: `{"room_id": "<uuid>"}` for a room, or
   `{}` for notifications.
   - Cookie sessions get **403**; browsers keep using their cookie.
   - For a room, membership is checked first (**404** otherwise).
2. The server returns `{ticket, expires_in: 30}`. The ticket:
   - is `secrets.token_urlsafe(32)` (256 bits), stored only as its SHA-256 hash in process memory;
   - is scoped to exactly one socket (`room:<id>` or `notifications`);
   - expires after 30 s;
   - is capped at 8 outstanding per session and 2048 per process (**429** beyond that).
3. The app connects to `wss://…/live?ticket=<ticket>` and sends `Origin` set to the API origin. If an
   `Origin` is present it must be trusted, exactly as for browsers. A refusal for that reason is logged
   (`Refused a ticket socket: untrusted Origin header.`, without the ticket or origin) so device testing
   can tell it apart from other refusals.
4. The server removes the ticket on its **first redemption attempt, valid or not** (no replay). The ticket
   resolves to the issuing session's hash. From then on the socket runs the **unchanged** loop:
   - session expiry, revocation and suspension checks on connect and on every iteration;
   - membership and closed-room checks;
   - the existing per-user and global connection limits (4/128 for rooms, 4/256 for notifications);
   - presence marking.
5. Logging out (or a password change) closes an open app socket with **1008**.

**Never in a URL:** the long-lived session token. Sending it as `?ticket=` is refused, and a test checks this.

**Note on logging:** uvicorn's INFO handshake line includes the URL, so tickets appear in container logs.
Each line is written after the ticket was already consumed, so a logged ticket cannot be replayed (the
replay test confirms the server refuses it). nginx's log format records no URLs.

**Mobile client** (`mobile/src/features/rooms/liveSocket.ts`):
- Fetches a fresh ticket for every attempt.
- Retries with capped exponential backoff: 1 s doubling to 30 s, ±20% jitter, reset after a 20-second
  stable link.
- Closes the socket when the app goes to the background and resumes at once in the foreground.
- Skips the remaining backoff when the network returns.
- Ignores events from replaced sockets.
- Treats a refused ticket (401/403/404), or an HTTP refetch showing lost access, as terminal.
- While not live, the room screen refetches `GET /api/rooms/{id}` on each close, and invitations fall back
  to polling `GET /api/rooms` every 30 s. A 401 anywhere signs the app out through the existing API client.

## 3. Backend changes and security measures

| File | Change |
| --- | --- |
| `backend/app/services/socket_tickets.py` (new) | Thread-safe in-memory ticket store: issue, redeem-once, scope check, TTL, caps |
| `backend/app/routers/study_rooms.py` | New `POST /api/rooms/live-ticket` (Bearer only, membership check). `socket_session_hash(socket, scope)`: the cookie path is unchanged and takes precedence; the ticket path is used only without a cookie, with untrusted Origins rejected and logged |
| `backend/app/main.py` | Creates `app.state.socket_tickets` at startup |
| `backend/tests/test_socket_tickets.py` (new) | 8 tests (see section 7) |
| `docs/architecture/04-…md`, `06-…md` | Documented the ticket design and the mobile reconnect rules |

No schema, migration or existing route contract changed. Tickets are process-local, like the room engine's
connection registry, because the API runs as one process. A restart only invalidates outstanding tickets.

## 4. Feature parity results

| Area | Result | Differences |
| --- | --- | --- |
| Profiles & account | Parity | No sound preference (the app has no sounds yet) |
| Achievements | Parity (display only; the server awards them) | — |
| Friends & presence | Parity | **Cancelling an outgoing request is not an existing feature**: no API and no website control, so it was not built. Presence pauses in the background by design |
| Community & shared decks | Parity | `https://…/shared/…` and `/u/…` web links do not open the app (universal links not configured); paste-a-link and the `queezo://` scheme routes are provided |
| Study Rooms | Parity for all website room functions | No chat or answer sounds; the deck carousel is a picker |
| Dashboard | Friends widget, public decks, room invitations and indicators added | — |

Room "session history" is listed in the brief "where supported". The website does not support it, so there
is nothing to mirror.

## 5. Dependencies added

None at runtime. The live test uses the `ws` package already in `node_modules` through Expo tooling, with a
small local type declaration (`src/testing/ws.d.ts`) instead of `@types/ws`.

## 6. Files

**Backend:**
- `app/services/socket_tickets.py` (new)
- `app/routers/study_rooms.py` and `app/main.py` (modified)
- `tests/test_socket_tickets.py` (new)

**Mobile, created:**
- Routes in `app/(app)/`: `user/[username].tsx`, `profile-edit.tsx`, `account.tsx`, `achievements.tsx`,
  `shared/[token].tsx`, `shared-practice/[token].tsx`, `room/[id].tsx`.
- Rooms in `src/features/rooms/`: `liveSocket.ts`, `logic.ts`, `useRoom.ts`.
- Social in `src/features/social/`: `api.ts`, `SocialProvider.tsx`, `ProfileView.tsx`, `HomeSocial.tsx`,
  `InvitePrompt.tsx`, `practice.ts`.
- Tests: `src/features/rooms/__tests__/liveSocket.test.ts`, `src/features/social/__tests__/social.test.ts`,
  `src/api/__tests__/live.phase5.test.ts` (opt-in), `src/testing/ws.d.ts`.

**Mobile, modified:**
- `app/(app)/_layout.tsx`: `SocialProvider`, the invite prompt and new routes.
- `app/(app)/(tabs)/_layout.tsx`: the Social badge.
- `(tabs)/social.tsx`, `(tabs)/profile.tsx` and `(tabs)/index.tsx`: the Home widgets.
- `src/features/study/StudyOptionsSheet.tsx`: shared tokens.
- `app/(app)/multiple-choice/[id].tsx`: shared "study again".
- `package.json`: the Jest ignore pattern `/live.` became `/live\.`, because the old regex also skipped
  `liveSocket.test.ts`.

**Docs:**
- `docs/architecture/04-authentication-and-security.md` and `06-multiplayer-study-rooms.md`
- `docs/mobile/FEATURE_PARITY.md`
- this report

## 7. Test results (commands actually run)

| Command | Result |
| --- | --- |
| Backend, full suite: `python -m pytest tests` in a throwaway container built from `backend/Dockerfile` (target `application`) with `backend/` mounted. The repo's `.venv` points to a missing interpreter | **738 passed, 1 skipped** (run before the two extra ticket tests and the refusal log line were added; the ticket and room suites were rerun afterwards) |
| Backend: `tests/test_socket_tickets.py` + `tests/test_study_rooms.py`, rerun after the last backend edit | **32 passed, 1 skipped** (8 ticket tests) |
| Website: `npm test` in `frontend/` | 156 passed |
| Mobile: `npx tsc --noEmit` | passes |
| Mobile: `npm test` | **11 suites, 103 tests passed** (14 new: socket lifecycle, room helpers, achievements, password rules, link parsing, shared shuffle) |
| Mobile: `npx expo-doctor` | 20/20 |
| Mobile: `npx expo export --platform android --platform ios` | both bundles built (3.8 MB) |
| Mobile: live test `live.phase5.test.ts` against a **disposable** backend container (temp SQLite, synthetic accounts, removed afterwards), with `--forceExit` | **7 of 7 passed** (each run needs a fresh container: throttles persist in its database) |

**Backend ticket tests** cover:
- the store's single-use, scope, expiry and caps;
- Bearer-only issuance, and room membership required;
- a notification socket with a ticket and no Origin;
- replay, the session token in the URL, a missing ticket and an untrusted Origin all refused;
- a room ticket refused on another room and as a notification ticket;
- a ticket socket marking the member connected and recording the disconnect;
- logout closing an open ticket socket (1008), with spare tickets then useless;
- a session expiring while a ticket socket is open (1008);
- the 4-per-user room connection limit on the ticket path (the 5th gets 1013; a slot frees on close);
- a web host and an app guest playing a challenge session to results, with chat and host-only controls.

**The live test** covers:
- **Profiles:** edits, the unlisted/public/private search and visibility rules, owner-only fields hidden from
  visitors, invalid interests, and report rules.
- **Friends:** request, accept, decline, presence online, unfriend, and the per-pair throttle.
- **Achievements:** server progress after creating a deck; visitors see earned items only.
- **Community:** private isolation, public search, shared view leaking no IDs, a private copy, shared
  Multiple-Choice start and cancel, and the link revoked when the deck goes private.
- **Tickets against real uvicorn:** cookie sessions get 403; replay, the session token, a missing ticket and
  an untrusted Origin are refused; a trusted Origin is accepted.
- **A room with two Bearer app players and one cookie web player:**
  - The host connects through the real `createLiveSocket` client.
  - A non-member is refused, and guests cannot change settings or start.
  - Ticket sockets count as connected for readiness, and the session starts.
  - All 4 questions were prepared without Ollama running (prepared options seen in the database).
  - App and web answers go into the same server session; the same choice is idempotent and a changed one is
    refused.
  - Chat from the app reaches the web player.
  - Backgrounding and foregrounding the app client (`pause()`/`resume()`) reconnects with a fresh ticket onto the same session.
  - Logout closes the app socket (1008).
  - The host ends the room and it returns 404.
- **Password change:** the old token returns 401.

**Not covered:**
- Physical Android and iOS devices: the native `WebSocket` header behaviour, backgrounding and network
  handover were exercised only through the Node client and unit tests.
- Room pause/resume by the host.
- Host handover on leave.
- The featured deck and display-name changes against the live server.
- Ollama-generated room distractors.

## 8. Remaining gaps, bugs and blockers

- **No device verification.** In particular, confirm on both platforms that `Origin` sent through the RN
  WebSocket options equals a trusted origin. If a platform sends a different `Origin`, the ticket is refused
  and the room shows "Reconnecting…".
- **Web links** do not open the app (needs universal/app links: domain association, native configuration).
- **No sounds or haptics** beyond simple vibrations.
- **No native notifications** for room invitations while the app is closed (push is out of scope).
- **Presence and the invite socket stop in the background**, so a backgrounded app appears offline after
  about 2 minutes and receives invitations when it returns.
- **The backend `.venv`** in the repository is broken (it points to a missing interpreter); tests were run in
  a container instead.
- No known critical bugs from the automated runs.

## 9. Manual Android and iOS verification

Use the ngrok setup in `docs/MOBILE_DEV_NETWORKING.md`, one Android phone, one iPhone and a desktop browser,
all on test accounts that are friends with each other.

1. **Profiles:**
   - Edit the bio, interests, avatar (watch the remaining count) and visibility.
   - Open your profile on the website; the changes are there.
   - Open a friend's profile; the online dot shows while their app or web is open.
2. **Friends:**
   - Send a request from the phone and accept it on the website.
   - Remove the friend from the website and refresh the app.
3. **Community:**
   - Make a deck public on the website, find it in Social → Decks, and copy it.
   - Practice it with a 10-second question timer and run Multiple-Choice.
   - Paste the website's share link into "Open a shared link".
4. **Rooms, cross-platform:**
   - The browser user invites the Android user; the prompt appears on the phone. Join.
   - Invite the iPhone user from the room's invite sheet.
   - Both phones mark ready; the browser host starts.
   - Answer on all three; reveal, leaderboard and results match everywhere.
   - Send chat from each.
5. **Lifecycle:**
   - During a question, background the iPhone for 30 s and return: "Reconnecting…" clears and the
     current question shows.
   - Switch the Android phone from Wi-Fi to mobile data mid-session.
   - Enable airplane mode for 1 minute and disable it; the room recovers.
6. **Revocation:**
   - Change the password on the website; both phones return to sign-in.
   - Sign in again and reopen the room; access follows membership.
7. **Host:**
   - Host from a phone; change deck, mode and seconds (guests see the notice).
   - Pause and resume a collaborative reveal.
   - Leave as host and confirm the earliest member becomes host.

## 10. Readiness for Phase 6

Functionally ready. Phase 6 should start with the device checks above, then:
- universal links for shared decks and profiles;
- native notifications for invitations, deadlines and Pomodoro;
- sounds and haptics;
- visual polish.
