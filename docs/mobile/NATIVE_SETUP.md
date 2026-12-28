# Queezo Mobile: native builds, push and app links

This guide covers what Expo Go cannot do: development builds, remote push for room invitations, and
Universal Links / App Links. Nothing here has been run against real accounts, credentials or a domain.
Each external step needs the project owner (accounts, payment, signing keys) and is marked **External**.

## What works where

| Capability | Expo Go | Development build |
| --- | --- | --- |
| Everything in Phases 2–5 (API, rooms, sockets, study) | Yes | Yes |
| Sounds (expo-audio) and haptics (expo-haptics) | Yes | Yes |
| Local notifications: Pomodoro and deadline reminders | Yes | Yes |
| Remote push: room invitations | No on Android (removed in SDK 53); iOS needs a dev build in practice | Yes, with credentials |
| `queezo://` links | Opens Expo Go's scheme instead; use `npx uri-scheme` with a dev build | Yes |
| `https://<domain>/…` Universal / App Links | No | Yes, after domain verification |

## 1. Development builds from Windows

Prerequisites: Node 20+, the repository's `mobile/` installed (`npm install`), and an Expo account
(**External**, free).

```powershell
cd mobile
npm install -g eas-cli
eas login                      # External: your Expo account
eas init                       # External: creates the EAS project; prints its project ID
```

Set the project ID for builds (it enables push tokens; see `app.config.ts`):

```powershell
$env:EAS_PROJECT_ID = "<project-uuid>"
```

Build profiles live in `mobile/eas.json`:

| Profile | Purpose |
| --- | --- |
| `development` | Dev client (`expo-dev-client`), internal distribution, Android APK, iOS device |
| `development-simulator` | Same, for the iOS Simulator (macOS only) |
| `preview` | Internal test build without the dev client, Android APK |
| `production` | Store builds (not used yet; do not publish) |

**Android**, either:
- Cloud: `eas build --profile development --platform android`. The free tier has a queue, and paid
  priority is optional.
- Local: install Android Studio and the JDK, then run `npx expo run:android` with a phone connected over
  USB.

**iOS** cannot be compiled on Windows. Use EAS cloud: `eas build --profile development --platform ios`.
Installing on a physical iPhone needs an **Apple Developer Program** membership (paid, **External**). EAS
then registers the device (`eas device:create`) and manages signing.

Then run the dev server and open the dev build:

```powershell
npx expo start --dev-client
```

`EXPO_PUBLIC_API_URL` must still point at the ngrok URL (`docs/MOBILE_DEV_NETWORKING.md`). For cloud builds,
set it as an EAS environment variable or in `mobile/.env` before building.

## 2. Android standalone preview

Configure `EXPO_PUBLIC_API_URL` on the EAS `preview` environment (also set it locally when invoking the
CLI so its config evaluation can read the value). Use an HTTPS origin reachable by the test device.
For an internal standalone APK build, run `eas build -p android --profile preview` after the owner
configures EAS and signing. Preview runs with the bundled JS and does not need Metro or Expo Go.

For a local rehearsal with debug signing, use a disposable checkout with Node,
JDK 21 (run `javac -version`) and the Android SDK tools. Set `ANDROID_HOME` to the SDK directory. Android SDK/NDK and Build Tools versions come from the
installed React Native/Expo Gradle projects. This checkout's React Native 0.88.2 uses Android
platform 37.0, Build Tools 37.0.0 and NDK 27.1.12297006. Use the generated Gradle wrapper.

```bash
cd mobile
npm ci
export APP_VARIANT=preview
export EXPO_PUBLIC_API_URL=https://queezo-staging.example.com
npx expo prebuild --platform android --no-install
(cd android && ./gradlew :app:assembleRelease)
apk=android/app/build/outputs/apk/release/app-release.apk
unzip -t "$apk"
"$ANDROID_HOME/build-tools/37.0.0/apksigner" verify --verbose --print-certs "$apk"
"$ANDROID_HOME/cmdline-tools/latest/bin/apkanalyzer" manifest application-id "$apk"
"$ANDROID_HOME/platform-tools/adb" install "$apk"
"$ANDROID_HOME/platform-tools/adb" shell am start -n app.queezo.mobile/.MainActivity
```

A clean Expo prebuild uses the generated debug signing configuration for the local release rehearsal.
Check the package ID and signer before sharing. Use an owner-managed signing key for an EAS preview or
store build, and never distribute the rehearsal key as a production credential. Verify sign-in,
shared data, offline recovery and notifications on the installed APK. Retain the package, certificate
fingerprint and artifact checksum. See [Expo’s local build guide](https://docs.expo.dev/guides/local-app-production/).

## 3. Remote push for room invitations

How it works: the app registers its Expo push token with `PUT /api/push/token` (app sessions only). The
server removes the token when the session is deleted and excludes expired sessions from delivery.
Registering the same device token under another session moves it. Switching accounts alone does not. On an invitation the backend sends one message per token
through the Expo Push Service and deletes tokens Expo reports as `DeviceNotRegistered`.

Steps, all **External** except the last two:

1. **EAS project**: `eas init`, as above. Set `EAS_PROJECT_ID` for builds.
2. **Android (FCM v1)**: create a Firebase project. Add an Android app with package `app.queezo.mobile`.
   Create a service-account key for FCM v1. Upload it with `eas credentials` (Android → Push Notifications).
   Supply the Firebase Android app config as a file in EAS named `GOOGLE_SERVICES_JSON`, or set the
   variable to a local absolute file path on a trusted build machine. The app config checks that the
   Firebase file contains the Queezo package. Keep the config and service-account key out of commits.
   When the EAS file variable is secret, device prebuild runs in the worker that can read it.
3. **iOS (APNs)**: with an Apple Developer membership, let `eas credentials` create an APNs key for
   `app.queezo.mobile`.
4. **Backend**: set `EXPO_PUSH_ENABLED=true` in `.env`, then `docker compose up -d backend`. Set
   `EXPO_ACCESS_TOKEN` only if you enable enhanced push security for the Expo project. Keep both values out
   of commits and logs.
5. **App**: Profile → Sounds & notifications → allow notifications. The invitations line shows whether
   registration succeeded or why it is unavailable (no project ID, simulator, Expo Go on Android, denied).

**Privacy:** sending a push shares the device token and a generic invitation alert with Expo.
The payload omits identity, room ID, code and URL. A tap opens the current account’s Study Rooms list.
Offline sign-out clears local credentials but cannot guarantee server revocation. A generic alert can still
arrive until the session expires, is revoked, or the token moves. Push remains off by default.

## 4. Universal Links (iOS) and App Links (Android)

The app accepts the website's own paths: `/shared/<token>`, `/u/<username>` and `/rooms/<id>`. Any other
path opens a "link isn't available" screen. To make `https://<domain>/…` open the app:

1. Build with `QUEEZO_LINK_DOMAIN=<domain>` set. `app.config.ts` then adds `applinks:<domain>` (iOS) and an
   `autoVerify` intent filter for those three path prefixes (Android).
2. Serve these files from the production domain over HTTPS, with no redirects (**External**: hosting and DNS):

`https://<domain>/.well-known/apple-app-site-association` (JSON, no file extension):

```json
{
  "applinks": {
    "details": [{
      "appIDs": ["<APPLE_TEAM_ID>.app.queezo.mobile"],
      "components": [{ "/": "/shared/*" }, { "/": "/u/*" }, { "/": "/rooms/*" }]
    }]
  }
}
```

`https://<domain>/.well-known/assetlinks.json`:

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": {
    "namespace": "android_app",
    "package_name": "app.queezo.mobile",
    "sha256_cert_fingerprints": ["<SIGNING_CERT_SHA256 from eas credentials>"]
  }
}]
```

3. Verify on devices:
   - **Android:** `adb shell pm get-app-links app.queezo.mobile` must show `verified`.
   - **iOS:** open the link from Notes or Messages, not by typing it into Safari's address bar.

   Publish the exact fingerprint for the APK installed by testers or the Play App Signing certificate
   for Play installs. The Play app-signing fingerprint can differ from the upload key.
   `python3 scripts/generate-app-associations.py STAGING_DIR --android-sha256 FINGERPRINT` generates
   Android JSON. Add `--apple-team-id TEAM_ID` when iOS signing is available. Deploy the files through
   `QUEEZO_ASSOCIATION_DIR` in [the production overlay](../production/DEPLOY.md) and verify their
   response content and status before device checks.

Testing the scheme without a domain: `npx uri-scheme open "queezo://shared/<token>" --android` (or
`--ios`). A link opened while signed out is kept until sign-in, then opened.

## 5. Permissions requested

| Permission | Platform | When |
| --- | --- | --- |
| Notifications (`POST_NOTIFICATIONS`) | Android 13+, iOS | When enabling a notification setting, or on the first Pomodoro start |
| Photo library | iOS (usage string in `app.json`), Android picker | When adding a photo to a card |
| `VIBRATE` | Android | Declared; used for haptics and timer alerts |

Camera and microphone are explicitly not requested (`cameraPermission: false`, `microphonePermission: false`,
and `RECORD_AUDIO` blocked).
