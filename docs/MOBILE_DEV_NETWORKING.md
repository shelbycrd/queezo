# Mobile development networking

The Expo app talks to Queezo through **one HTTPS base URL**. In development the preferred way to get one
is an **ngrok** tunnel that forwards to the existing nginx gateway on `127.0.0.1:8080`. No Queezo service
gets a new published port, and no CORS configuration is needed: the native app does not enforce CORS, and
the web app stays same-origin.

```
Phone (Expo app) ──HTTPS──> ngrok edge ──tunnel──> ngrok agent (host) ──> 127.0.0.1:8080 (nginx)
                                                                           ├─ /api/      -> backend
                                                                           ├─ /api/gwa/  -> gwa
                                                                           └─ room WebSocket path -> backend
```

Mobile calls use `Authorization: Bearer <session_token>`. See
[04-authentication-and-security.md](architecture/04-authentication-and-security.md).

Nothing here has been run by the assistant that wrote it. Check each step on your machine.

## 1. Install and authenticate ngrok (Windows)

```powershell
winget install --id ngrok.ngrok
ngrok version
```

Create a free account at ngrok.com, then register your own authtoken once. The token is a secret: paste
it only into this command, never into `.env`, the repository, chat or logs.

```powershell
ngrok config add-authtoken <YOUR_NGROK_AUTHTOKEN>
```

A free account includes one static dev domain (`<name>.ngrok-free.app` or `.ngrok-free.dev`, shown in the
ngrok dashboard under Domains). Using it keeps the URL stable, so steps 4 and 6 are done once.

## 2. Start Queezo locally

```powershell
docker compose up -d --build
```

nginx stays bound to `127.0.0.1:${APP_PORT:-8080}`. Do not change that binding.

## 3. Open a tunnel

With your static dev domain (recommended):

```powershell
ngrok http 8080 --url https://<your-dev-domain>
```

Without one, ngrok assigns a random `https://<id>.ngrok-free.app` URL on every run:

```powershell
ngrok http 8080
```

Copy the printed `https://` forwarding URL. Older ngrok agents use `--domain` in place of `--url`.

## 4. Trust the tunnel origin

Production-style Host validation stays on. Queezo rejects any `Host` that is not the netloc of a trusted
origin, so add the ngrok URL (exact origin, no wildcard, no trailing slash) to `.env`:

```dotenv
AUTH_ENV=development
AUTH_COOKIE_SECURE=false
AUTH_TRUSTED_ORIGINS=http://localhost:8080,http://127.0.0.1:8080,https://<your-ngrok-host>
```

Then recreate the Python services so they read the new value:

```powershell
docker compose up -d backend gwa
```

Development mode accepts only loopback HTTP or HTTPS origins, so the HTTPS ngrok URL is valid. Wildcards
such as `https://*.ngrok-free.app` and plain-HTTP LAN addresses are rejected at startup by design. A
random URL needs this edit after every restart; the static dev domain needs it once.

## 5. Verify from the host

```powershell
curl.exe -s https://<your-ngrok-host>/api/health
curl.exe -s -X POST https://<your-ngrok-host>/api/auth/mobile/login -H "Content-Type: application/json" -d "{\"email\":\"you@example.com\",\"password\":\"<your password>\"}"
```

An untrusted Host should return 400:

```powershell
curl.exe -s -o NUL -w "%{http_code}" -H "Host: attacker.example" http://127.0.0.1:8080/api/auth/me
```

The free tier shows a browser warning page to requests that look like they come from a browser. If a
`curl` or the app receives that HTML page instead of JSON, send the header `ngrok-skip-browser-warning:
1` (or a custom `User-Agent`) with the request. This is ngrok's documented behaviour, not something this
repository has verified from the app; if the app needs it, add it to the mobile API client for
development builds only.

The ngrok agent also serves a local inspector at `http://127.0.0.1:4040`, which lists every request and
response. Request bodies include credentials and tokens, so do not share screenshots of it.

## 6. Configure the mobile app

One variable, no path suffix, no trailing slash:

```dotenv
EXPO_PUBLIC_API_URL=https://<your-ngrok-host>
```

All endpoints derive from it: `/api/...`, `/api/gwa/...`. Expo `EXPO_PUBLIC_*` values are embedded in the
app bundle, so never put secrets in them.

### Run the app

```powershell
cd mobile
copy .env.example .env        # then edit EXPO_PUBLIC_API_URL to your ngrok URL (.env is git-ignored)
npm install
npx expo start --clear        # scan the QR code with Expo Go (SDK 58) on the phone
```

Order of operations: `docker compose up -d --build` -> `ngrok http 8080` -> add the ngrok origin to
`AUTH_TRUSTED_ORIGINS` -> `docker compose up -d backend gwa` -> set `EXPO_PUBLIC_API_URL` ->
`npx expo start --clear`. Restart Expo after editing `.env`. Checks: `npm test`, `npm run typecheck`,
`npx expo-doctor`. Optional API type reference: `npm run generate:types` (see
`mobile/scripts/generate-api-types.mjs`).

The component showcase (Home -> "Component showcase") appears only in development builds.

## Alternative: Cloudflare Tunnel

Any HTTPS tunnel to `http://localhost:8080` works the same way once its origin is in
`AUTH_TRUSTED_ORIGINS`. For Cloudflare:

```powershell
winget install --id Cloudflare.cloudflared
cloudflared tunnel --url http://localhost:8080
```

A quick tunnel gives a random `https://<words>.trycloudflare.com` URL that changes every run (so step 4
is repeated each time); a named tunnel on your own domain is stable.

## Things to know

- **Shared client IP.** Traffic arriving through the tunnel reaches nginx from the local tunnel agent, so
  nginx and the app see one address for every phone. The per-IP rate limits (nginx 60 r/s, login 30 and
  signup 10 per 15 minutes) are then shared by all tunnel users. Fine for one developer; do not read it
  as production behaviour.
- **Stays closed.** The database, Ollama, backend and GWA are not published. Only nginx listens, only on
  loopback. Anyone with the tunnel URL can reach the app, so stop `ngrok` when you finish and use a
  disposable account. Consider `AUTH_PUBLIC_SIGNUP=false` while a tunnel is open.
- **WebSockets** (Study Rooms) are not covered: they still authenticate with the cookie only.
- **Production** keeps `AUTH_ENV=production`, `AUTH_COOKIE_SECURE=true` and HTTPS trusted origins; the
  same Bearer endpoints work there without further changes.
