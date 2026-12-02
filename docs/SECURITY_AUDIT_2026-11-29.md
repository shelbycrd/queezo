# Queezo Security Audit — 2026-11-29

> **Update after remediation:** F-01, F-02 and F-03 were fixed the same day (see section 6). The findings below describe the state *at audit time*; their status line notes the fix. F-05, F-06 and F-07 remain open defense-in-depth items.

Scope: black-box and white-box review of the local checkout (working tree at `main`, with uncommitted changes). Active testing was run only against an **isolated, disposable** Compose stack (`queezo-audit`, loopback port 18080, its own volume, synthetic `example.com` accounts). The real stack and its data were not touched. No application source was modified and nothing was committed. No secrets were found, so none are quoted.

## 1. Executive Summary

**Posture: good.** The application defends every major attack class that was tested. No Critical or High issue was confirmed. Authorization, CSRF/Origin, session handling, upload validation, injection resistance, room security, and rate limiting all held under adversarial testing.

**Production readiness:** acceptable **provided it is deployed with `AUTH_ENV=production`, HTTPS origins and secure cookies**. The Compose and `.env.example` defaults are development-mode, which weakens several controls (F-03).

| Severity | Count | Findings |
|---|---|---|
| Critical / High | 0 | — |
| Medium | 0 | — |
| Low | 3 | F-01, F-02, F-03 |
| Informational / defense-in-depth | 3 | F-05, F-06, F-07 |

**Top risks**
1. Targeted login lockout of a known email (F-01, Confirmed, Low).
2. Development defaults shipped in Compose / `.env.example` (F-03, Configuration-dependent).
3. Content-Security-Policy contains only `frame-ancestors`, so it adds no XSS mitigation (F-05).

**Limitations / not tested:** account-suspension session replay (needs the operator CLI), live Ollama behaviour (mocked/static review only), TLS termination (no HTTPS in the test stack), the Admin Console (server-local, not reachable through nginx), OWASP ZAP/Semgrep/Gitleaks/Trivy/Bandit (not installed; not installed globally per rules — manual grep and `pip-audit`/`npm audit` were used instead), multi-process or very large load/DoS testing (only bounded floods were run).

## 2. Findings

### F-01 — Per-email login throttle allows targeted lockout
- **Status:** Confirmed — **FIXED** · **Severity:** Low · CWE-645 / OWASP A07
- **Where:** `backend/app/auth/service.py` `reserve_login_attempt`, `backend/app/auth/router.py:98-134`
- **Evidence:** 5 failed logins for a victim's email within 15 minutes returned 429 for the victim's correct password from other clients. Successful login resets the bucket only after verification.
- **Impact:** an anonymous attacker can keep a known user from logging in (availability only; no credential exposure).
- **Remediation:** key the lock on (email, IP) in addition to the global email bucket, or keep the email bucket as a soft delay (exponential back-off) and let a valid device cookie bypass it.
- **Regression test:** attacker IP fails 5×, a second IP with the correct password still succeeds.

### F-02 — Oversized integer path parameters cause HTTP 500
- **Status:** Confirmed — **FIXED** · **Severity:** Low · CWE-190 / A04
- **Where:** routes with `int` path params, e.g. `/api/decks/{id}`, `/api/cards/{id}`, `/api/deadlines/{id}`, `/api/decks/{id}/cards`, `/api/schedule/history/{id}`
- **Evidence:** `GET /api/decks/9223372036854775808` and `/api/decks/99999999999999999999` → 500 (SQLite integer overflow); `…807` → 404. The body is scrubbed ("An unexpected server error occurred."), so no data leaks.
- **Impact:** noisy logs/alert fatigue; no data exposure, no crash of the process.
- **Remediation:** declare path ids as `Annotated[int, Path(ge=1, le=2**63-1)]` (or a shared alias), or add a handler mapping `OverflowError` to 404.
- **Regression test:** each route above returns 404/422 for `2**63`.

### F-03 — Development defaults in Compose and `.env.example`
- **Status:** Configuration-dependent — **FIXED (fail-closed)**; Compose/`.env.example` still default to development for local use · **Severity:** Low (becomes Medium if deployed as-is) · A05
- **Where:** `compose.yaml` (`AUTH_ENV` default development), `.env.example:5-6`
- **Evidence (test stack, dev mode):** cookie `queezo_session` has `HttpOnly; SameSite=Lax` but **no `Secure`**; `/docs`, `/redoc`, `/openapi.json` are served (public route map); Host allowlist off.
- **Remediation:** document a production `.env` template, or fail closed when binding to non-loopback with `AUTH_ENV=development`.

### F-05 — CSP only sets `frame-ancestors`
- **Status:** Defense-in-depth · **Severity:** Informational · A05
- **Where:** `nginx/security-headers.conf`
- **Evidence:** response header `Content-Security-Policy: frame-ancestors 'none'`. No `script-src`/`default-src`. Currently no XSS was found (all user text is HTML-escaped by `escapeContent`; `v-html` only receives escaped text or static icons), so this is a safety net, not an active hole.
- **Remediation:** add `default-src 'self'; img-src 'self' data:; script-src 'self'; object-src 'none'; base-uri 'none'` after testing the Vite build.

### F-06 — WebSocket location lacks the security-header include
- **Status:** Defense-in-depth · Informational. Handshake still enforces Origin (evil/null/missing → 403) and auth.

### F-07 — Containers lack hardening options
- **Status:** Defense-in-depth · Informational. Backend already runs as uid 10001 and the port is loopback-only. Consider `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, `tmpfs` for `/tmp`.
- Also: the base image's `pip` (25.0.1) has 5 distinct known advisories (`pip-audit`); it is build tooling, not imported at runtime. Upgrade pip in the Dockerfile.

## 3. Attack Resistance Matrix

| Attack | Component | Result | Severity | Evidence |
|---|---|---|---|---|
| Unauthenticated route sweep | All `/api/*` | Defended | — | Every non-public route 401 |
| Account enumeration | login/signup | Defended | — | Uniform messages, dummy hash for unknown accounts, duplicate signup 409 generic |
| Brute force / lockout abuse | login | **Confirmed (F-01)** | Low | 429 for victim after 5 attacker attempts |
| Session fixation | login | Defended | — | Attacker-supplied cookie replaced on login |
| Session replay after logout | auth | Defended | — | Old cookie → 401 for reads and writes |
| Session replay after password change | auth | Defended | — | All sessions deleted; old cookie 401 |
| Session after suspension | auth | Not tested | — | Needs operator CLI; code review shows `_live_session` and login join `suspended_at` |
| Mass assignment | signup, deck/card/profile PATCH | Defended | — | `extra=forbid` → 422 for owner_id, share_token, deck_id, role, is_admin |
| IDOR: decks, cards, sessions, deadlines, schedule, export, shared tokens | Flashcards API | Defended | — | Bob vs Alice resources: 404 everywhere; lists/search/export contain no foreign data |
| Shared-token exposure | `/api/shared/decks/{token}` | Defended | — | Private/unlisted → 404; token rotates on visibility change; anon → 401 |
| CSRF (missing/wrong/other-user token) | all writes | Defended | — | 403 |
| Origin: evil / null | all writes | Defended | — | 403 |
| No-Origin request | writes | Defended | — | Accepted only with valid CSRF; `Sec-Fetch-Site: cross-site` → 403 |
| CORS preflight / reflection | all | Defended | — | No `Access-Control-*` headers emitted |
| Cross-site WebSocket hijacking | `/live` sockets | Defended | — | Evil/null/missing Origin and anon → 403 |
| Stored XSS (deck, card, bio, name, chat) | Frontend | Defended | — | Payloads stored verbatim, rendered via `escapeContent` |
| SQL injection | search, params | Defended | — | Payloads return normal results; ORM binds |
| Path traversal | export, ids | Defended | — | Encoded traversal → SPA/404, no file read |
| Image upload (SVG, polyglot, MIME spoof, bomb, oversize, URL, `javascript:`) | card images | Defended | — | All 422; magic bytes, dimensions ≤16.7MP, 1.5 MiB cap |
| CSV formula injection | export | Defended | — | `csv_cell` prefixes formula starts |
| Import abuse (size, count) | cards/import | Defended | — | 413 above body limit; idempotency `import_id` required |
| Malformed JSON, deep nesting, bigint, huge body | API | Defended | — | 400/413/422, no 500 |
| Integer overflow in path ids | multiple routes | **Confirmed (F-02)** | Low | 500 on ≥2⁶³ |
| Pagination abuse | list/search | Defended | — | limits validated (422) or clamped |
| Resource quotas | decks/cards/subjects | Defended (static) | — | 100 decks, 150 cards, 40 subjects, media bytes |
| Rate limiting | nginx | Defended | — | 360-request burst → 202×429 |
| Signup race (same email, 8 parallel) | auth | Defended | — | 1×201, rest 409/429 |
| Room outsider access (HTTP) | Study Rooms | Defended | — | 404 on all 11 actions |
| Room outsider WebSocket | Study Rooms | Defended | — | 403 |
| Non-host host-actions | Study Rooms | Defended | — | 403 settings/start/decks/end/transfer/lobby |
| Private deck sharing via room | Study Rooms | Defended | — | Another user's private deck → 404 |
| Chat flood / room-create spam | Study Rooms | Defended | — | 196/200 chat and 11/15 creates → 429 |
| WS connection flood | Study Rooms | Defended | — | 4 concurrent per user, then 403 |
| GWA API validation / auth / CSRF | GWA service | Defended | — | Auth required; extra, bool, NaN/Inf, >15 courses, huge decimals → 422; evil origin 403 |
| Prompt injection via card text | AI distractors | Defended (static) | — | Card JSON passed as data with instruction, output validated, same-deck fallback |
| Cache cross-account leakage | distractor cache | Defended (static) | — | Cache lookups scoped by `owned_flashcards(user_id)` |
| User-controlled Ollama endpoint / SSRF | AI | Defended (static) | — | `OLLAMA_BASE_URL` from env only |
| API docs exposure | FastAPI | Configuration-dependent (F-03) | Low | Served in dev mode, hidden in production by middleware |
| Security headers | nginx | Partial (F-05/F-06) | Info | nosniff, referrer, X-Frame-Options present; CSP minimal |
| Secrets in repo/history | Git | Defended | — | No `.env`, DB, key files in 48 commits; only `.example` files tracked |
| Dependency CVEs | npm / pip | Defended (app deps) | — | `npm audit --omit=dev` 0 vulnerabilities; `pip-audit`: only pip itself |
| Admin Console reachability | nginx | Not tested | — | Documented as server-local |

## 4. Remediation Roadmap

**Phase 1 (quick, low risk)**
- F-02: bounded integer path alias / overflow handler + regression tests.
- F-07: upgrade pip in the backend Dockerfile.

**Phase 2**
- F-01: soften per-email lockout (IP-aware or back-off).
- F-05/F-06: add real CSP and include headers in the WebSocket location.

**Phase 3**
- F-03: production `.env` template and fail-closed startup for non-loopback binds in development mode.
- F-07: container hardening flags.

**Phase 4 (ongoing)**
- Add CI jobs: `pip-audit`, `npm audit`, Gitleaks, Semgrep, Trivy image scan.
- Add the regression tests listed above; schedule a live-Ollama and TLS-terminated retest.

## 5. Existing Security Strengths
- Argon2id, hashed session tokens, session rotation on login, all-session revocation on password change, constant-shape login failures.
- HMAC CSRF tokens bound to the session plus Origin and Fetch-Metadata checks on every write; WebSockets enforce Origin and membership.
- Consistent 404-for-unauthorized pattern that avoids resource enumeration; private-by-default decks; rotating share tokens.
- Strict Pydantic schemas (`extra=forbid`), body-size limits per route class, scrubbed error envelopes.
- Strict image validation, CSV formula neutralisation, escaped rendering of all user text.
- Per-user throttles for rooms, invitations, lookups, plus nginx rate limiting.
- Non-root backend container, loopback-only published port, pinned/verified SQLite build, owner-scoped AI cache with data-vs-instruction separation.

## 6. Remediation Results (same day)

Application changes made after the audit; nothing committed.

| Finding | Change | Files |
|---|---|---|
| F-01 | The five-attempt limit is now keyed on (email, client address), so an attacker's failures no longer block the owner. A looser account-wide limit of 25 attempts per 15 minutes still bounds distributed guessing. Residual risk: an attacker using 25+ addresses can still lock an account for 15 minutes. | `backend/app/auth/service.py`, `backend/app/auth/router.py` |
| F-02 | Shared `RowId` path type (`1 ≤ id ≤ 2⁶³−1`) applied to every integer id path parameter (decks, cards, deadlines, schedule history/subjects, study, multiple-choice). Out-of-range ids now return 422 instead of 500. | `backend/app/schemas.py`, `routers/{decks,deadlines,schedule,study,multiple_choice}.py` |
| F-03 | `AUTH_ENV=development` now refuses to start with any non-loopback plain-HTTP trusted origin (loopback and HTTPS tunnel origins such as ngrok remain allowed), so a public deployment that forgot production settings fails closed instead of running with insecure cookies and public API docs. | `backend/app/auth/config.py` |
| Docs | Authentication chapter updated. | `docs/architecture/04-authentication-and-security.md` |

**Behavior note:** id `0` or negative now returns 422 rather than 404.

**Regression tests added** (`backend/tests/test_auth.py`): attacker-address lockout does not affect the owner, account-wide limit still enforced, development rejects non-loopback origins, oversized ids return 422 and `2⁶³−1` returns 404. The existing throttle-metadata test was updated for the new bucket.

**Verification:** full backend suite run in a disposable container: **699 passed, 1 skipped**. The live audit stack was removed before the fixes, so the fixes were verified by tests only, not by re-running the live attacks. The real Docker stack was not rebuilt.

**Updated counts:** Open Low: 0 · Fixed Low: 3 · Open informational: 3 (F-05, F-06, F-07).
