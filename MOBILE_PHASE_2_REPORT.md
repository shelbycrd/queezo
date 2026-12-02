# Mobile Phase 2 report: foundation, API integration and authentication

Date: 2026-12-02. Nothing was committed or pushed.

## Summary

`mobile/` now holds an Expo (SDK 58) + TypeScript + Expo Router app that signs in against the existing
backend with the Phase 1 Bearer endpoints. No backend code changed in Phase 2. The only edit outside
`mobile/` is `.dockerignore` (adds `mobile`) plus a run section in `docs/MOBILE_DEV_NETWORKING.md`.

Screens (temporary, no mock data): session-loading, login, registration, Home (user info, sign out), deck
list (real decks from `GET /api/decks`, pull-to-refresh, loading/error/empty states), and a retry screen
shown when the server cannot be reached.

## Dependencies (installed versions)

expo 58.1.0, react 19.3.0, react-dom 19.3.0 (pinned to match react), react-native 0.88.1, typescript 6.0.3,
expo-router 58.0.33, expo-secure-store 58.0.3, expo-network 58.0.6, expo-font 58.0.12, expo-constants
58.0.16, expo-linking 58.0.17, expo-splash-screen 58.0.15, expo-status-bar 58.0.5,
react-native-safe-area-context 5.11.1, react-native-screens 4.30.1, @tanstack/react-query 5.108.4,
@expo-google-fonts/quicksand 0.4.1. Dev: jest 30.5.2, jest-expo 58.0.16, @types/jest 30.0.0,
react-test-renderer 19.3.0. `openapi-typescript@7.9.1` is fetched on demand by `npm run generate:types`
(not a dependency). `npm audit` reports 20 moderate advisories inside the Expo toolchain; no forced fix was
applied (it would downgrade Expo).

## Structure

```
mobile/
  app/            _layout.tsx (providers, route guards), (auth)/login|signup, (app)/index|decks
  src/api/        client.ts errors.ts queryClient.ts types.ts generated/schema.d.ts
  src/auth/       controller.ts (state machine) storage.ts (SecureStore) access.ts AuthProvider.tsx
  src/features/   decks/api.ts, auth/fieldErrors.ts
  src/components/ ui.tsx   src/hooks/useAppLifecycle.ts   src/theme/   src/config.ts   src/testing/
  scripts/generate-api-types.mjs   assets/   app.json   .env.example   tsconfig.json
```

Identifiers: iOS bundle id and Android package `app.queezo.mobile`, scheme `queezo`.

## Auth and API behaviour

- One client (`createApiClient`) on `EXPO_PUBLIC_API_URL` (validated: http(s), HTTPS in release, no
  credentials/query). Adds `Authorization: Bearer`, uses `credentials: 'omit'` (cookie + Bearer is a 400),
  15 s timeout, parses the `{error:{message,details}}` envelope, maps failures to `auth | network | timeout |
  rate_limit (Retry-After) | server | client | stale`.
- Token is stored only in SecureStore (`queezo_session_v1`, device-only keychain class). It is never logged
  and never in error objects.
- Startup: load, discard if locally expired, else validate with `GET /api/auth/me`. 401 clears the session
  and shows "session ended". Network/timeout/5xx/429 keeps the token and shows a retry screen.
- 401 clears the session only if the rejected token is still the current one. A response arriving after the
  session changed is dropped (`stale`), via request token identity plus a controller generation counter.
- Logout clears local state first, then revokes only this token with `POST /api/auth/logout`; a failed
  revoke is reported on Home. Query cache is cancelled and cleared on every session change; deck query
  keys include the user id.
- TanStack Query: reads retry only transient errors (max 2); mutations never retry; refetch on app
  foreground and reconnect.

## Commands

```powershell
docker compose up -d --build
cloudflared tunnel --url http://localhost:8080
# add the printed https origin to AUTH_TRUSTED_ORIGINS in .env, then:
docker compose up -d backend gwa
cd mobile; copy .env.example .env   # set EXPO_PUBLIC_API_URL
npm install; npx expo start --clear
```

## Verification actually performed

| Check | Result |
|---|---|
| `npm test` (jest-expo, 3 suites) | 36 passed |
| `npx tsc --noEmit` | clean |
| `npx expo-doctor` | 20/20 (after moving `splash` into the expo-splash-screen plugin) |
| `npx expo export --platform android --platform ios` | both Hermes bundles built (2.7 MB each) |
| Live backend (disposable container built from the working tree, temp SQLite, port 18765, synthetic user, removed afterwards) | signup 201, `/me` 200, `GET /api/decks` 200, deck create with Bearer 201, mobile login 200, web cookie login 200, mobile logout 204, revoked token then 401, second mobile token still 200, web cookie session still 200 after mobile logout, wrong password 401 with envelope |
| `npm run generate:types` | produced `src/api/generated/schema.d.ts` from the live OpenAPI |

Tests cover: client headers/envelope/401/429/5xx/timeout/network/stale/no token leak; query retry policy;
login/signup success and failure, closed signup (403), rate limit; SecureStore persistence, corrupt and
unreadable entries; restore, local expiry, server 401, network/5xx/429 keeping the session; route area
mapping and redirect on rejection; logout (ok, offline, already revoked, only this token); account switch
cache isolation; late response/401 from a previous session; authenticated deck fetch; URL validation.
Existing backend and web tests were not re-run: no backend or web source changed in this phase.

## Not verified / limitations

- **No Android or iOS execution.** No emulator, simulator, Expo Go device or physical device was used;
  only the bundle export and unit/live-API checks above ran. UI rendering, fonts, SecureStore on real
  keystores and AppState/network listeners are untested on a device.
- The Cloudflare tunnel was not started; live checks went directly to a container on localhost, so nginx,
  the tunnel and Host validation for the tunnel origin are unverified in this phase.
- Component/render tests were not added (react-native testing-library peers conflict); tests are logic-level.
- Registration field errors: the backend's 422 for a bad password returned only `{error:{message}}` (no
  per-field `details`), so the screen shows that message; the field-level path is unexercised against the
  real backend.
- Generated types are a reference only; `src/api/types.ts` is hand-written and not yet derived from them.
- Session length is fixed at 7 days with no refresh; the user must sign in again after expiry.
- The `mobile/` tree is untracked and uncommitted; the build image tag used for live checks was deleted.

## Readiness for Phase 3 (design system)

Ready. Theme tokens (`src/theme`) and primitives (`src/components/ui.tsx`) are small and isolated and can be
replaced without touching auth or API code. Before relying on it, run the app once on a device or emulator
through the tunnel using the commands above.
