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

## Android preview artifact

The cloud built a standalone ARM64 release APK with Gradle 9.4.1, JDK 21, Android SDK 37.0 and
NDK 27.1.12297006. ZIP integrity, the APK Signature Scheme v2 debug signature, package
`app.queezo.mobile` version 0.1.0 (1), target SDK 36, the launchable activity and the embedded
Hermes bundle were verified. The APK is 37,359,330 bytes.

SHA-256 `8edb43568992cdb319d4e503fc2123bf86b959fe3c69699c9dbd01baf1531938`

The build embeds `https://queezo.example.invalid` for packaging verification. Rebuild for an
accessible staging origin before signing in. The cloud had no connected Android device or emulator,
so installation and launch remain device checks.

## External release checks

A selected 24/7 host, public DNS, trusted certificate and monitored off-host backup destination
are still required. Test first on isolated staging before using existing Queezo data. Android device
QA needs an installable build pointed at that staging origin, tester devices and the signing
certificate fingerprint for App Links. Real push needs a configured EAS project and Firebase
credentials. iOS distribution, APNs and the Apple association check follow separately.
