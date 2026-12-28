# Phase 9 release readiness

Started from `c98a517`, which contains the merged Phase 7–8 branch. Android is the first distribution
target. Use the [native build guide](NATIVE_SETUP.md) and the [production runbook](../production/DEPLOY.md).

## Production rehearsal

The Compose overlay configures direct TLS, canonical HTTP redirects, Secure cookies, closed public
signup, isolated API ports and bounded gateway/API logs. Both APIs check the shared SQLite schema and
auth table for readiness. Ollama is optional. The production gateway serves the two app association
files from a read-only mount and returns 404 for missing files.

Compose resolved successfully with the backup overlay and published only the gateway’s 80/443
ports. The cloud had no Docker daemon. Nginx 1.28.3 and both FastAPI services ran directly on
loopback with a disposable TLS certificate and database. A scripted smoke verified redirect, headers,
both API readiness probes, access controls, hidden docs and association files. Chromium used the real
website to sign in and create a private deck. A mobile Bearer client read that deck and received a
Study Rooms snapshot over WSS. A separate server booted a recovered copy, retained the private deck and rejected the previous session.

## Test results

| Check | Result |
| --- | --- |
| Full baseline backend run | 745 passed, 1 optional live Ollama skip |
| Added readiness test | Passed |
| Clean frontend install, tests and production build | 156 passed, Vite build passed |
| Clean mobile install, TypeScript and Jest | 123 passed |
| Expo Doctor | 20/20 |
| Disposable live tool and room suites | 6 tool and 7 social/room tests passed |
| Android / iOS release JavaScript exports | Both passed, 4,048,990 and 4,056,469 byte Hermes bundles |
| App Links and Firebase config | Build introspection passed with a fixture; preview rejects plain HTTP |

