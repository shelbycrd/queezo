# Mobile phases 7 and 8

Cloud review from `af2692d`. No deployment, native build, production data or push credentials were used.

## Layout

Compared the supplied sketch with the existing website and tab source. Kept the separate Home greeting,
schedule, five shortcuts, deadlines, public decks and compact streak. Decks retains contextual controls
and creation on My Decks. Social keeps the friend list, request and invite sheets and Study Rooms.
Profile retains its overlapping avatar, actions, About, achievements and decks. Tools stays in the tab bar.

- Tab and shortcut sizing uses available safe width. Dialog actions and sheet titles scroll with content.
  Profile badges use fewer columns on narrow screens or with large text.
- Segmented label contrast rose from 2.88 to 5.23 on the track and 4.02 to 5.74 on white.
  Radio selection is exposed to accessibility services. Public decks remain visible after a failed refresh.
- Chromium at 320, 375 and 430 px exercised the Decks route with synthetic data and switched My/Public.
  A separate harness exercised weekday and notification controls. No horizontal overflow was detected.
  These temporary React Native Web previews used mocked navigation, API hooks, icons and native services.
  They do not validate native typography, keyboard behavior, safe areas or full-app navigation.

## Reliability and checks

- Expo invitations contain a generic alert. Taps open the current Study Rooms inbox. Local reminders
  check the user and item ID. The app queues scheduling and cleanup across logout. Offline sign-out
  cannot revoke the server session immediately, so generic alerts can still arrive.
- Room sockets coalesce duplicate foreground events and retry transient setup failures. The live test
  now requires a new session snapshot after reconnect. Server teardown frees the subscriber slot before
  waiting for cancelled tasks.
- Clean install, TypeScript, 123 Jest tests and 20 Expo Doctor checks passed. Hermes exports measured
  4,048,831 bytes on Android and 4,056,132 on iOS. These sizes exclude assets.
- Disposable SQLite and loopback FastAPI services passed 6 tool tests including GWA and 7 social/room
  tests including two mobile clients and one web-cookie client. The stricter room suite passed three runs.
  Web tests passed 156/156 and Vite built after reconstructing the missing ignored changelog from dated
  feature commits. The original local changelog contents were unavailable.
- Initial backend run had 744 passes, one skipped live Ollama test and one notification teardown failure.
  After fixing cleanup, the affected push, ticket and room suites passed 37 tests with the Ollama skip.
  The expanded notification reconnect test also passed five separate runs. The full suite was not rerun.

## Before distribution

On physical Android and iOS development builds, test narrow screens, larger text, screen readers,
keyboard and gesture insets, foreground and cold notification taps, account switching, offline logout,
permission changes and repeated room background/network transitions alongside the website. Check
timer completion and reminder delivery without duplicates. Repeat live Ollama preparation separately.
Follow [native setup](NATIVE_SETUP.md) for EAS, FCM/APNs, HTTPS and domain association before release.
