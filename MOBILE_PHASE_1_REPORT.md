# Mobile Phase 1 report: authentication and development networking

Status: backend foundation implemented and tested. Nothing is committed or pushed. React Native and Expo are not initialized, and the website UI is untouched.

## 1. Implementation summary

- **Bearer sessions.** Protected routes accept `Authorization: Bearer <session_token>` alongside the web cookie. The token is the existing `auth_sessions` token: `secrets.token_urlsafe(32)`, stored only as a SHA-256 digest, with the fixed 7-day lifetime, suspension check and revocation. There are no JWTs, refresh tokens or new tables, and no schema change.
- **Explicit mobile endpoints.** `POST /api/auth/mobile/signup` and `POST /api/auth/mobile/login` run the web flow, including origin checks, throttles and `AUTH_PUBLIC_SIGNUP`. They return the token in the body and set no cookie.
- **CSRF.** The CSRF exemption depends only on how the session was authenticated: a validated Bearer header. A client-identification header (for example `X-Queezo-Client`) has no effect, and a test confirms it. Cookie sessions keep CSRF and Fetch Metadata checks.
- **Ambiguity.** A request with both a session cookie and a Bearer header is rejected with 400 before either credential is evaluated.
- **Shared behavior.** `/me`, logout, password change and the separate GWA service (which uses the same `require_user`) all work with Bearer.
- **Networking.** No code or compose change was needed. `AUTH_TRUSTED_ORIGINS` is already env-driven and development mode already accepts HTTPS origins. I added documentation and an `.env.example` note.

## 2. Files

Created:
- `backend/tests/test_mobile_auth.py` (33 tests)
- `docs/MOBILE_DEV_NETWORKING.md`
- `MOBILE_PHASE_1_REPORT.md`
- `docs/MOBILE_PHASE0_AUDIT.md` (Phase 0)

Modified by this phase:
- `backend/app/auth/dependencies.py`: `presented_credentials`, source-aware CSRF, request state.
- `backend/app/auth/router.py`: mobile routes and Bearer-aware `/me`, logout and password change.
- `docs/architecture/04-authentication-and-security.md`: new "Mobile Bearer sessions" section.
- `.env.example`: comment only.

`dependencies.py`, `router.py`, the architecture chapter and `.env.example` also carry other people's uncommitted edits. Most other modified or deleted files in `git status` predate this work and were not touched. Review the `git diff` of those four files before committing.

## 3. Mobile auth API contract

All responses are `Cache-Control: no-store` and carry no `Set-Cookie`.

Login:

```http
POST /api/auth/mobile/login
Content-Type: application/json

{"email": "you@example.com", "password": "<password>"}
```

```json
{
  "token_type": "Bearer",
  "session_token": "<opaque, ~43 chars>",
  "expires_at": "2026-12-09T08:30:00Z",
  "expires_in": 604800,
  "user": {"id": 1, "email": "you@example.com", "username": "you", "display_name": "You"}
}
```

The `user` object is the web user view without `csrf_token`. Its exact fields follow the existing profile view.

Signup (201): `POST /api/auth/mobile/signup` with `display_name`, `username`, `email`, `password` and `confirm_password`. It returns the same body. Errors: 403 if public signup is closed, 409 for duplicates, 422 for validation, 429 for throttling.

Authenticated calls:

```http
GET /api/auth/me
Authorization: Bearer <session_token>
```

The response is the user view plus `expires_at`, without `csrf_token`.

| Call | Result |
| --- | --- |
| `POST /api/auth/logout` with Bearer | 204. Deletes only that session. |
| `POST /api/auth/password` with Bearer | 200. Deletes all of the account's sessions, web and mobile. |
| Missing, malformed, unknown, expired, revoked or suspended token | 401 |
| Cookie and Bearer together | 400 "Send either a session cookie or a Bearer token, not both." |
| Bad credentials | 401. Shared login throttles apply and return 429. |

Mobile login with a previous Bearer token present replaces that session, like web login with the old cookie.

## 4. Development networking

Full steps are in [docs/MOBILE_DEV_NETWORKING.md](docs/MOBILE_DEV_NETWORKING.md). In short:

```powershell
winget install --id Cloudflare.cloudflared
docker compose up -d --build
cloudflared tunnel --url http://localhost:8080
# add the printed https origin to AUTH_TRUSTED_ORIGINS in .env, then:
docker compose up -d backend gwa
```

The app's base URL is `EXPO_PUBLIC_API_URL=https://<tunnel-host>`. Every HTTP API goes through it via nginx. The loopback-only port binding, production Host validation, and the unexposed database, Ollama, backend and GWA are unchanged. No CORS was added.

## 5. Security measures

- No token in URLs. The token is read only from the `Authorization` header and is not logged. The backend access log is already off.
- Only digests are stored. Tokens are never returned by any endpoint other than mobile login and signup.
- Origin is still validated on Bearer requests when an `Origin` header is present.
- Suspension, ownership checks and the shared throttles (login 30 per IP, 5 per email and IP, 25 per email; signup 10 per IP) apply equally to web and mobile. A test shows the web and mobile limits share counters.
- Wildcards and plain-HTTP remote origins are still rejected at startup. A test covers this.

## 6. Test results

Run in a throwaway `python:3.12-slim` Docker image with the pinned requirements, because the repo `.venv` is broken (its interpreter path is missing).

| Suite | Result |
| --- | --- |
| `tests/test_mobile_auth.py` | 33 passed |
| Full backend suite | 732 passed, 1 skipped |
| Frontend (`npm test`) | 156 passed, 0 failed |

The 33 new tests cover cookie and CSRF regression, mobile login, signup, validation and logout, malformed, expired, revoked and suspended tokens, mixed credentials including GWA, password change revocation across web and mobile, concurrent sessions, ownership isolation, GWA with Bearer, and Host validation and development origins.

Not run: the live Cloudflare Tunnel, a real device, and live Ollama. The skipped backend test was skipped before this work.

## 7. Remaining issues and unverified behavior

- **WebSockets** (Study Rooms, presence) still authenticate by cookie only, by instruction. React Native WebSocket header support on iOS and Android is unverified. Phase 2 needs a decision, such as a short-lived one-time ticket.
- **Tunnel not exercised.** The commands are untested here. Check that cloudflared forwards the public `Host` (the default) and that nginx passes it through, which `nginx.conf` suggests.
- **Shared client IP behind a tunnel.** All phones appear as one address, so per-IP throttles are shared. This is development only.
- **Quick-tunnel URLs change on every run**, which means editing `AUTH_TRUSTED_ORIGINS` and recreating `backend` and `gwa`. A named tunnel avoids that.
- **Fixed 7-day lifetime.** There is no sliding renewal, so the app must send the user back to login on 401. There is no per-device session list or remote revocation.
- **`user` payload shape** was not independently versioned. Define the TypeScript types from the OpenAPI output in Phase 2.
- **Closed signup** returns 403 on the mobile route, as on web. The app should handle it.
- **Uncommitted history.** The tree has many unrelated pending changes; see Section 2.

## 8. Readiness for Phase 2 (Mobile Project Foundation)

Ready. The auth contract is stable and tested, and the networking approach is documented. Phase 2 can scaffold Expo with TypeScript and an `EXPO_PUBLIC_API_URL` setting. It would store `session_token` in SecureStore and use a single API client that adds the Bearer header, clears the token and routes to login on 401. Before building Study Rooms, decide how to authenticate WebSockets.
