# Queezo Phase 0: Mobile Architecture and Compatibility Audit

Audit date: 2026-12-02. Read-only: no source code was changed.
Method: the auth stack, middleware, compose and nginx files, database setup, WebSocket handlers, route tables, the shared browser JS, and the browser-API usage were read in source. Route handlers outside auth and rooms were inspected by route table and selected excerpts, not line by line. Items marked **(verify)** are not confirmed in code or on a device and need a spike.
Working-tree note: 23 files had uncommitted changes at audit start (including a deleted `resume.py` and `HomeContinue.vue`). Findings reflect the working tree, not `HEAD`.

## 1. Verdict

The backend is mobile-ready with a small, additive auth change. No database migration and no new backend service is needed.

- The API is JSON over HTTP under `/api`, with a uniform error envelope `{"error":{"message", "details"?}}`. All business logic and persistence are server-side, apart from the exceptions in section 4.
- The blocker is authentication transport. The session lives in an HttpOnly, `Secure`, `__Host-` cookie, and writes need a CSRF header. WebSockets authenticate by cookie plus an `Origin` allow-list. React Native can technically carry cookies, but doing so is fragile, so a bearer-style session is recommended (section 3).
- Several features are browser-local only and will not sync: Pomodoro, card drafts, recent visits, sound and chat preferences, deadline view mode.
- Production is blocked by the current network setup: compose binds `127.0.0.1:8080` only, and production needs HTTPS and a public hostname (section 8).

## 2. Current architecture

| Layer | Finding (source) |
|---|---|
| Repo | `backend/`, `frontend/`, `nginx/`, `docs/`, `compose.yaml`, `compose.dev.yaml`, `compose.backup.yaml`. No TypeScript anywhere; frontend is plain JS. |
| Frontend | Vue 3.5.46, vue-router 4, Vite 8.3.8. Only two runtime deps. No CSS framework. |
| Backend | Python 3.12, FastAPI 0.165, Starlette 1.10, SQLAlchemy 2.0.36, Pydantic 2.10, uvicorn 0.34, argon2-cffi, websockets 16. |
| GWA service | Second FastAPI app (`app/gwa/main.py`): `GET /api/gwa/health`, `POST /api/gwa/calculate`. Stateless Decimal math. Shares the DB volume only for session validation. |
| Database | SQLite, single file at `/data/queezo.db` on a shared Docker volume. WAL, `busy_timeout=30000`, `foreign_keys=ON`. `PRAGMA user_version` is 10. Writes use `BEGIN IMMEDIATE`. Migrations are additive with a verified pre-migration snapshot. |
| Proxy | nginx serves the SPA and proxies `/api/` to `backend:8000`, `/api/gwa/` to `gwa:8000`, and WebSocket `/api/rooms/{id}/live`. `limit_req` is 60 r/s per client IP, burst 120. Body limit 5 MB. |
| AI | Ollama is external (`OLLAMA_BASE_URL`, default `host.docker.internal:11434`, model `qwen3:1.7b`). Used server-side only, for multiple-choice distractors. Mobile never talks to it. |
| Config | Env vars: `AUTH_ENV`, `AUTH_COOKIE_SECURE`, `AUTH_TRUSTED_ORIGINS`, `AUTH_PUBLIC_SIGNUP`, `FORWARDED_ALLOW_IPS`, `OLLAMA_*`, `MCQ_*`. |
| Admin | CLI-only inside the backend container (`python -m app.cli admin`). Not an HTTP surface. |

Browser assumptions in the architecture:
- Same-origin routing only. There is **no CORS middleware** (`grep CORSMiddleware` finds nothing). `fetch('/api…')` uses relative URLs with `credentials:'same-origin'`.
- Cookie name, cookie flags, CSRF token and `Origin` checks all assume a browser.
- Production rejects any request whose `Host` header is not the netloc of a trusted origin (`middleware.py`), except the two health paths.
- `/docs`, `/redoc` and `/openapi.json` return 404 in production. An OpenAPI schema is therefore not available from production for client type generation. Generate it from a dev instance.

## 3. Authentication and security

### Current behaviour
- **Register:** `POST /api/auth/signup` (five fields, JSON only). Gated by `AUTH_PUBLIC_SIGNUP`, which defaults to **false in production**. Rate limit 10 per IP per 15 min.
- **Login:** `POST /api/auth/login` (`email`, `password`). Argon2id (t=3, m=64 MiB, p=4) with a dummy-hash path for unknown emails. Throttles: 30 per IP, 5 per email+IP pair, 25 per email, per 15-minute window.
- **Session:** `secrets.token_urlsafe(32)`, stored only as a SHA-256 hash in `auth_sessions`. Fixed 7-day expiry, with no sliding renewal and no refresh. The cookie is `__Host-queezo_session` (secure) or `queezo_session`, HttpOnly, SameSite=Lax.
- **CSRF:** `csrf_token = HMAC-SHA256(session_token, "queezo-csrf-v1")`, returned in the login response and `/auth/me`, sent as `X-CSRF-Token` on non-GET requests. `Origin` is checked **only if present**. `Sec-Fetch-Site: cross-site` is rejected.
- **Logout:** `POST /api/auth/logout` deletes the current session row. **Password change** deletes **all** of the user's sessions.
- **Multiple devices:** supported. Login creates a new row and deletes only the presented old token, so concurrent sessions across devices already work. There is no "list my devices" or "revoke one other session" endpoint. The operator can revoke via the CLI.
- **Email verification and password recovery:** not implemented (`email_verified` is always `False`). Account deletion is operator-only.
- **Authorization:** `require_user` plus per-resource ownership helpers (`owned_query`, `require`). Room routes check membership and host status.
- **Suspension:** suspended users fail session lookup immediately.

### Can mobile use this?
Yes, with one addition. Options:

| Option | Assessment |
|---|---|
| A. Reuse the cookie session as-is | RN's networking layer stores cookies natively, but `Secure` + `__Host-` cookies, manual CSRF handling and invisible cookie state make it hard to control, debug and clear on logout. WebSockets would need a `Cookie` header and a trusted `Origin` header set by hand. Not recommended. |
| B. **Reuse the same session token, transported as `Authorization: Bearer`** (recommended) | Smallest change. The `auth_sessions` table, hashing, expiry, revocation and throttles are unchanged. The token is stored in Expo SecureStore. Bearer requests are not subject to CSRF, because browsers do not attach the header automatically. |
| C. Access and refresh tokens | More secure on paper but needs new tables, rotation logic and replay detection. This is unnecessary for the first release. Revisit only if short-lived access tokens become a requirement. |

**Recommendation: option B.** Concretely:
1. Opt in with a header such as `X-Queezo-Client: mobile` on `POST /api/auth/login` (and signup). The response then includes the session token in the body, and no `Set-Cookie` is sent. The web flow stays byte-for-byte unchanged.
2. In `optional_user`, accept `Authorization: Bearer <token>` as an alternative to the cookie. When the token came from the Authorization header, skip the CSRF and `Origin` checks. When it came from the cookie, keep them exactly as they are. The two paths must remain distinct, so a cookie-borne request can never skip CSRF.
3. The same logic goes into `socket_session_hash` for WebSockets. Today it requires the `Origin` to be in the trusted list. Accept the bearer token without that check **(verify)**: RN on iOS may send no `Origin`, and RN on Android derives one from the URL. Pass the token as a header via RN's WebSocket options, or, if that proves unreliable, via a short-lived one-time WebSocket ticket, never in the query string, because URLs are logged by proxies.
4. Add `POST /api/auth/logout` support for bearer (works unchanged once `require_user` accepts the token, but the handler reads `request.cookies[...]` directly and will `KeyError`; it needs the same extraction helper, as do `/auth/me` and `/auth/password`).
5. Fixed 7-day expiry: decide whether mobile should get a longer or sliding lifetime. Forcing re-login weekly is poor mobile UX. A sliding extension on use, limited to bearer sessions, is a small change.
6. Optional: add `GET /api/auth/sessions` and `DELETE /api/auth/sessions/{id}`, with a device label stored at login, for per-device revocation.

### Regression risks for the website
- Any change that makes the CSRF or `Origin` check conditional must key on **how the token arrived**, not on a client-controlled header alone. A request with a cookie must always get the full checks.
- `login_account` and `rotate_session` read `request.cookies` to delete the old session; the bearer path needs its own equivalent so mobile logins do not leak old sessions.
- Throttling keys on client IP. Mobile carriers use CGNAT, so many users can share one IP. The per-IP limit (30 attempts per 15 min) and the nginx 60 r/s limit could lock out unrelated users. Watch this once real mobile traffic arrives.
- Do not add a wildcard CORS policy. Native clients do not need CORS at all.
- Do not weaken the production `Host` allow-list. The mobile app must call the same public host that is in `AUTH_TRUSTED_ORIGINS`.

## 4. Feature compatibility matrix

"Mobile Ready" means the server API is sufficient; the UI must still be built natively.

| Feature | Data Storage | API Available | Mobile Ready | Cross-Platform Sync | Required Changes |
|---|---|---|---|---|---|
| Auth/account | Server (`users`, `auth_sessions`) | Yes (`/api/auth/*`) | After auth change | Yes | Bearer transport (sec. 3). |
| Home dashboard | Server (aggregates `/api/dashboard`, activity, schedule, deadlines, friends) | Yes | Yes | Yes | None. Verify `/api/dashboard` against the in-progress working-tree edits. |
| Decks / flashcards | Server (`decks`, `flashcards`; images as base64 data URLs up to 1.5 MiB per side) | Yes (CRUD, bulk move/delete, import) | Yes | Yes (refetch) | Image picking via Expo ImagePicker and base64 encoding. Card writes allow ~3.2 MB bodies. |
| Card drafts | **Browser localStorage** (`queezo:card-draft:v1`) | No | n/a | **No** (by design) | Reimplement with AsyncStorage, or drop. |
| Classic study | Server (`study_sessions`, `study_reviews`); server-side scheduling | Yes (`/study/*`) | Yes | Yes | Per-session timing uses browser `sessionStorage` (`study-options.js`); replace with in-memory state. |
| Multiple-choice | Server (sessions, questions, distractor cache); grading server-side | Yes (`/multiple-choice/*`, async prepare returning 202, then polling) | Yes | Yes | Client must poll session status. Reuse the logic in `multiple-choice-session.js`, which only depends on `api()`. |
| AI distractors | Server + Ollama | Via MC endpoints | Yes | Yes | None on mobile. Ollama availability is a server concern. |
| Study Rooms | Server (`study_rooms`, members, sessions, messages) | HTTP writes + WebSocket reads | Needs verification | Yes (same rooms as web) | WebSocket auth (sec. 3 and 5). |
| GWA calculator | **Stateless**: computed by `POST /api/gwa/calculate`; nothing is saved | Yes | Yes | **n/a (nothing persisted)** | None. Inputs are lost on exit. Decide whether that is acceptable. Reuse `gwa-input.js` formatting. |
| Pomodoro | **Browser localStorage**, per account (`queezo.pomodoro.v1.user.<id>`); only completed pomodoros are reported (`POST /api/activity/pomodoro`) for streaks | Partial | Needs rebuild | **No** timer state or settings; yes for study-day credit | Rebuild the timer natively (see below). Reuse `pomodoro-core.js` (pure, no DOM). Replace Web Notifications + service worker with local notifications. |
| Class schedule | Server (`schedule_*`, history/archives) | Yes | Yes | Yes | None. Time/timezone logic needs checking against device timezone. |
| Deadline tracker | Server; reminders **polled** (`POST /api/deadlines/reminders/check`, 60 s timer); view mode in localStorage | Yes | Yes | Yes (list view mode is local) | Reminders only fire while a client polls. Mobile needs either local scheduled notifications derived from deadlines, or server push (new work). |
| Profiles | Server | Yes (`/api/profiles/*`) | Yes | Yes | Avatar upload via ImagePicker. |
| Achievements | Server (`user_achievements`) | Yes (via profile/dashboard) | Yes | Yes | None. |
| Friends and presence | Server | Yes (`/api/friends/*`, `POST /friends/presence`) | Yes | Yes | Presence is client-driven heartbeat; must pause when the app is backgrounded. |
| Community and shared decks | Server; share links `/shared/{token}` | Yes | Yes | Yes | Deep linking / universal links for shared URLs. |
| Search | Server; recent visits in localStorage (opaque refs only) | Yes (`/api/search`, `/search/recent`) | Yes | Partial (recents are local) | Recents need AsyncStorage, or a server-side store. Optional. |
| Data export | Server | Yes (`/api/export/*`), CSV/JSON download | Yes | n/a | Uses `URL.createObjectURL`; replace with Expo FileSystem + Sharing. |
| Account settings | Server | Yes (`/auth/password`) | After auth change | Yes | Password change signs out every device. |
| Admin | CLI only, server-local | No HTTP API | **Not applicable** | n/a | None. Intentionally excluded from mobile. |
| Sounds | Browser Web Audio; preference in localStorage | n/a | Rebuild | No | `expo-audio`. |

Pomodoro detail: the timer state (phase, remaining time, settings) exists only in one browser. A user who starts a timer on the web and opens the phone sees nothing. Options: (1) accept per-device timers for v1 and document it (recommended for v1); (2) later add a small server table for timer state and settings. The streak credit already syncs.

## 5. Real-time communication

- **Transport:** plain WebSockets, with no SSE and no client polling for rooms.
  - `/api/rooms/{id}/live` streams a per-viewer room snapshot.
  - `/api/rooms/notifications/live` streams invitations/overview (4 sockets per user, 256 total; the room socket allows 128 total).
- **Auth:** session cookie plus an `Origin` in the trusted list; otherwise the socket is closed with 1008.
- **Protocol:** server-push only. The server re-reads state about every 0.75 s and sends on change, or at least every 15 s. A client frame is treated as a protocol violation and closes the socket. All writes (answer, ready, chat, pause, leave) are CSRF-protected HTTP calls.
- **Heartbeat/presence:** `seen_at` is refreshed about every 10 s. On disconnect the server records `disconnected_at` (`mark_disconnected`). nginx `proxy_read_timeout` is 60 s, so the 15 s keep-alive send is sufficient.
- **Reconnect:** `reconnect=True` on the server marks the member back. The server holds the authoritative state, so a client that reconnects gets a full snapshot. The web client reconnects itself (`RoomView.vue`).
- **Mobile concerns:**
  - Backgrounding: iOS and Android suspend sockets within seconds. On foreground the client must reconnect and refetch, and must not assume the stream was continuous. Server timers keep running, so a backgrounded player can miss a timed question. This is a product decision, not an infrastructure gap.
  - Wi-Fi/cellular switches and flaky networks: handle `close`/`error` with capped exponential backoff, and use NetInfo to trigger an immediate retry.
  - App kill: handled like a disconnect.
  - Capacity: 4 sockets per user. A web tab plus mobile plus a reconnect storm could hit the cap, and the server would answer 1013. The client should treat 1013 as "retry later".
- **Same rooms for web and mobile?** Yes. There is no client-type concept; the room engine is client-agnostic. The only change is the WebSocket authentication path (sec. 3). **(verify on both iOS and Android which headers RN actually sends.)**

## 6. Database and synchronization

- SQLite in WAL mode on one volume, written by `backend` (and read by `gwa`). Writes are short, serialized with `BEGIN IMMEDIATE`, and connections are per request. This supports web + mobile at student-scale load. It is single-node by design. Scaling beyond one host would mean moving off SQLite, but **nothing found justifies migrating now**.
- Ownership: nearly every table is scoped by `user_id` through `owned_query`/`require`.
- Concurrency: there is no optimistic concurrency. Resources carry `updated_at`, but no `ETag`/`If-Match`/version is checked on update (the exception is deadline `reminder_version`, an internal counter). The result is last-write-wins on decks, cards, schedule and deadlines. Two devices editing the same card silently overwrite one another. This is acceptable for v1, but mobile makes it likelier.
- Duplicate requests: creating decks, cards and deadlines via `POST` is not idempotent. A retry after a timeout on a weak mobile connection can create a duplicate. Do not auto-retry non-idempotent writes in the mobile client in v1. Consider an `Idempotency-Key` later.
- Offline: no endpoint supports offline queues or delta sync. List endpoints return full snapshots, and `decks` returns every owned deck unpaginated.
- **Recommended v1 sync strategy:** online-first. Fetch on screen focus, pull-to-refresh, and refetch when the app returns to the foreground. Use real-time only for Study Rooms and invitations (already WebSocket). Show an offline banner, and queue nothing. The server stays the source of truth.
- Pagination is inconsistent: deadlines use `limit`/`offset` (≤100), profile decks and search use `page`/`limit`, session lists cap at 50, and `GET /decks` is unpaginated. Add pagination to `/decks` if users have many decks.
- Backups: pre-migration snapshots exist; `outputs/backups` and `compose.backup.yaml` exist. Mobile adds no new backup concern.

## 7. Code reusability

| Item | Class | Notes |
|---|---|---|
| `pomodoro-core.js`, `gwa-input.js`, `card-content.js`, `password-strength.js`, `profile-data.js`, `shared-practice.js`, `icons.js` | **Directly reusable** | Pure JS (grep found no DOM or storage use). Need only a TypeScript wrapper or `.d.ts`. |
| `multiple-choice-session.js` | Minor changes | Depends only on `api()`. |
| `api.js` + `auth-state.js` | Minor changes | Logic (error envelope, `ApiError`, 401 handling, `authVersion` race guard) is worth porting, but the fetch call is relative-URL and cookie-based. The mobile client needs a base URL and a bearer header. |
| `study-options.js` | Minor changes | Uses `sessionStorage`. |
| `services/*.js` (deadlines, schedule, rooms, achievements, etc.) | Minor changes / mixed | Several import Vue refs (`shallowRef`, `watch`) and `session.js`, which uses `BroadcastChannel`, `window`, `document`. Logic can be ported, but the files cannot be imported as they are. |
| `audio.js` | Replace | Web Audio and `fetch` of audio assets. |
| `pomodoro.js` (service) | Replace | `Notification`, `serviceWorker`, `localStorage`, `window`. |
| All `.vue` files, `css/`, vue-router | Replace | Rebuild in React Native. |
| `drafts.js`, `recent-visits.js`, `data-export.js`, `photos.js` (FileReader), `notice.js` (clipboard) | Replace | Browser APIs. |
| Design tokens | Extract manually | The pastel-blue theme lives in CSS (`css/cloud-theme.css`, etc.), not in a token file. Copy the values by hand into a mobile theme file. |
| Types / validation schemas | None to reuse | The frontend has no TypeScript. Pydantic schemas are Python. |

**Shared package?** Not recommended up front. Only about 7 small pure files are shareable, they are untyped JS, and a workspace package would force bundler, Metro and test-runner changes in the web build for little gain. Start with `mobile/` having its own `src/lib`, copying or porting those files, and add a `packages/shared` later only if duplicated logic starts to drift. For API types, generate TypeScript from the FastAPI OpenAPI schema (from a dev instance) instead of hand-writing them. That gives a single source of truth without changing the web app.

## 8. Networking and deployment

Current: compose publishes only nginx, on `127.0.0.1:${APP_PORT:-8080}`. `backend` and `gwa` have no published ports, and SQLite is a file on a volume. Internal services stay unreachable from outside, which is correct. The proxy IP is pinned (`172.31.252.2`) and trusted via `FORWARDED_ALLOW_IPS`. The `127.0.0.1` binding means a phone cannot reach the dev stack as configured.

| Scenario | Base URL / approach |
|---|---|
| Android emulator | `http://10.0.2.2:8080` reaches the host's loopback. Add `http://10.0.2.2:8080` to `AUTH_TRUSTED_ORIGINS` (dev mode accepts loopback or HTTPS origins only, so this needs a config check: `10.0.2.2` is not loopback by the `config.py` rule, and `AUTH_ENV=development` would reject it). Android also blocks cleartext HTTP by default in release builds. |
| iOS simulator | `http://localhost:8080` works. |
| Physical phone (dev) | Preferred: an HTTPS tunnel (Cloudflare Tunnel or ngrok) pointing at `localhost:8080`. `config.py` already allows HTTPS tunnels in development mode, and the `Host` check passes if the tunnel hostname is listed in `AUTH_TRUSTED_ORIGINS`. Alternative: LAN IP, which needs the compose port binding changed to `0.0.0.0` (do not do that on untrusted networks), a Windows firewall rule, and cleartext allowances in the app. Not recommended. |
| Expo Go vs dev build | Expo Go works against any reachable URL. Switch to a dev build once a native module outside Expo Go is needed (section 9). |
| Production | A public HTTPS hostname with a valid certificate in front of nginx (or a TLS-terminating proxy; the stack currently has none), `AUTH_ENV=production`, `AUTH_COOKIE_SECURE=true`, and the hostname in `AUTH_TRUSTED_ORIGINS`. HTTPS is mandatory: iOS App Transport Security and Android cleartext rules block plain HTTP. |

Configuration: read the API base URL from `EXPO_PUBLIC_API_URL` (env per build profile). Do not hard-code URLs. Use `wss://` derived from the same base for WebSockets. Keep Ollama, SQLite and `gwa` unexposed.

## 9. Mobile technology stack

| Technology | Verdict | Reason |
|---|---|---|
| React Native + Expo + TypeScript | **Necessary** | Per the plan; Expo SDK should be pinned to the current stable release at project creation. |
| Expo Router | **Recommended** | File-based routing; handles deep links (`/shared/{token}`) well. React Navigation is the alternative. |
| Expo SecureStore | **Necessary** | Stores the session token. |
| TanStack Query | **Recommended** | Matches the "fetch on focus/refetch" sync strategy. Gives caching and refetch-on-foreground without custom state code. |
| AsyncStorage | **Optional** | Only for the local-only items (Pomodoro, drafts, preferences). |
| Expo Notifications | **Optional for v1** | Local notifications for the Pomodoro and deadline reminders need no backend. Remote push needs a new server component and is out of scope for v1. Push on Android requires a dev build, not Expo Go. |
| EAS Build | **Necessary for release** | It is the practical route for iOS builds from Windows. |
| EAS Submit | **Optional** | Convenience; store submission can be done manually. |
| NetInfo, ImagePicker, FileSystem/Sharing, expo-audio | **As needed** | Reconnect logic, card images, export, sounds. |

Windows note: iOS builds cannot run locally on Windows. Use EAS cloud builds and test on a physical iPhone via a dev build or TestFlight. An Apple Developer account is required for device builds. Android can be developed locally.

## 10. Proposed repository structure

Add `mobile/` as a sibling. Existing services stay untouched. The proposed layout is illustrative; the list below is what I would start with.

```text
Queezo/
├── backend/            (unchanged except the auth addition)
├── frontend/           (unchanged)
├── nginx/              (unchanged)
├── mobile/
│   ├── app/            Expo Router screens: (auth)/, (tabs)/home, decks, study, rooms, tools, profile
│   ├── src/
│   │   ├── api/        fetch client, typed endpoints, generated types
│   │   ├── auth/       SecureStore token, session provider
│   │   ├── features/   decks, study, rooms, pomodoro, deadlines, schedule, gwa
│   │   ├── lib/        ported pure logic (gwa-input, pomodoro-core, ...)
│   │   └── theme/      tokens copied from cloud-theme.css
│   ├── app.config.ts, eas.json, package.json, tsconfig.json
├── docs/               (this file; add a mobile chapter under docs/architecture/)
└── compose.yaml        (unchanged)
```

- `packages/shared/` is deferred (section 7).
- `mobile/` should have its own `package.json` and lockfile and stay outside `frontend/` so `docker build` contexts, the nginx image and `frontend` CI are unaffected. Check `backend/Dockerfile` and `nginx/Dockerfile` copy only their own directories (not read in this audit).
- Add a `.dockerignore` entry for `mobile/` if the build context is the repo root. `compose.yaml` uses `context: .`, so this matters.

The pasted brief ended mid-sentence at "Explain: Mobile application directory organization", so the remaining "Explain" bullets were not available. Section 10 covers directory organization only.

## 11. API compatibility classification

| API group | Class | Notes |
|---|---|---|
| `/api/auth/*` | **Minor changes** | Bearer path, response token, logout/me/password extraction (sec. 3). |
| `/api/decks`, `/cards`, `/dashboard`, `/cards/bulk/*`, import | Compatible once auth works | Unpaginated deck list. |
| `/api/decks/{id}/study`, `/study/*` | Compatible | |
| `/api/multiple-choice/*`, `/shared/decks/{token}/multiple-choice` | Compatible | Async prepare with polling. |
| `/api/community/*`, `/shared/decks/{token}` | Compatible | Share URLs need deep links. |
| `/api/activity/*`, `/dashboard/activity` | Compatible | |
| `/api/schedule/*` | Compatible | |
| `/api/deadlines/*` | Compatible (reminders need a mobile strategy) | |
| `/api/profiles/*`, `/api/friends/*` | Compatible | Presence heartbeat is client-driven. |
| `/api/search/*`, `/api/export/*` | Compatible | |
| `/api/rooms/*` HTTP | Compatible after auth change | |
| `/api/rooms/*/live`, `/notifications/live` | **Minor changes** | WebSocket auth accepts only cookie + trusted Origin. |
| `/api/gwa/*` | Compatible | Unauthenticated-looking; confirm whether `calculate` requires a session (not verified). |

Cross-cutting: all requests must not depend on `Origin`/`Sec-Fetch-Site` (RN sends neither on HTTP, so `check_origin` passes as written). Error shape is consistent (`error.message`, optional `error.details[]`). nginx rate limiting is per IP (see CGNAT risk). Browser-dependent behaviour: cookie auth, CSRF header, relative paths, WebSocket cookie/Origin.

## 12. Risks and open questions

1. WebSocket header behaviour in RN on iOS vs Android is **unverified**; build a 1-day spike before committing to the design.
2. Fixed 7-day sessions: choose mobile session lifetime.
3. Deadline reminders: local notifications derived on-device, or server push?
4. Pomodoro sync: per-device for v1, or a server table?
5. CGNAT and IP-based throttles for mobile users.
6. Last-write-wins and non-idempotent POSTs on flaky mobile networks.
7. The 23 uncommitted working-tree changes (including removed `resume.py` / `HomeContinue.vue`) should be settled before generating API types.
8. No TLS terminator in the compose stack; production hosting is undecided.
9. Docs vs code: `AUTH_SETUP.md` says the default signup behaviour is open locally; production defaults to closed signup, so a mobile "Sign up" screen may be non-functional in production. Confirm the product intent.

## 13. Suggested next phase

Phase 1: add bearer-token auth (backend only, with tests proving web cookie and CSRF behaviour is unchanged), a WebSocket auth spike on real iOS and Android devices, and an HTTPS tunnel dev setup. Then scaffold `mobile/` and ship login, decks and classic study first.
