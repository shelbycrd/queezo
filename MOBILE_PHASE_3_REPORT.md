# Mobile Phase 3 report: design system

Scope: the React Native + Expo app in `mobile/`. The website UI and backend were not modified. Nothing was
committed or pushed. No WebSocket authentication, dashboard or bottom-tab navigation was added.

## 1. Implementation summary

- A central theme in `mobile/src/theme/` now holds every color, font, text style, spacing step, radius,
  size, shadow and motion value. Screens contain no hardcoded colors, font names or font sizes.
- 17 reusable typed components in `mobile/src/components/`, exported from one barrel (`index.ts`). The old
  `ui.tsx` was removed and every importer migrated.
- The six Phase 2 screens were redesigned on the new components with no change to auth, API, session
  persistence or data retrieval logic: Login, Registration, Session loading, Home, Deck list, and a
  Logout confirmation dialog.
- A development-only component showcase was added (`app/(app)/showcase.tsx`).
- `docs/MOBILE_DEV_NETWORKING.md` now makes **ngrok** the preferred development setup; Cloudflare Tunnel is
  kept as a short alternative. `mobile/.env.example` wording follows.

## 2. Design tokens and typography

Derived from the website (`frontend/css`, `frontend/public/assets/queezo-cloud.svg`): pastel-blue palette,
Quicksand, rounded shapes, soft borders and shadows.

| File | Contents |
| --- | --- |
| `theme/colors.ts` | `background #eef3ff`, `surface`, `surfaceMuted`, `lavender`, `line`, `lineStrong`, `ink #435572`, `muted #60738f`, `primary #4c73c4` (+ `primaryPressed`, `onPrimary`, `focus`), disabled, danger, error, success, info, `overlay`, `skeleton`, `shadow` |
| `theme/typography.ts` | Quicksand 500/600/700 (`fonts`); `type` scale: display 30/38, title 24/32, heading 19/26, body 16/24, bodyStrong, label 14/20, caption 13/18, button 16/22; `maxFontScale = 1.6` |
| `theme/layout.ts` | `spacing` (2, 4, 8, 16, 24, 32, 48), `radius` (12, 20, 28, pill), `sizes` (touch 48, control 52, icon 22, maxContentWidth 560, ...), `shadows`, `motion` |

Text styles are applied only by the `Text` component (variants + tones), so font scaling is capped in one
place. Primary text/background pairs follow the website's colors; contrast was chosen to match it but was
not measured with a contrast tool.

## 3. Reusable components

`Text`, `Icon` (Ionicons wrapper), `Logo` (SVG cloud mascot), `Button` (primary, secondary, outline,
destructive; loading, disabled, optional icon), `IconButton` (required accessibility label), `TextInput`
(label, hint, validation error, show/hide password, `inputRef` for focus chaining), `Card`, `Badge`,
`Divider`, `ListItem`, `ScreenContainer` (safe area, keyboard avoidance, max content width, scroll or
fixed), `ScreenHeader`, `Modal`, `ConfirmDialog`, `BottomSheet`, `LoadingIndicator`, `Skeleton`,
`SkeletonList`, `EmptyState`, `ErrorState` (retry), `Notice` (inline banner), `ToastProvider` + `useToast`.

Modal and BottomSheet use React Native's built-in `Modal` (no gesture library). Interactive elements have
roles, labels and states, minimum 48dp touch targets, and pressed/focused/loading/disabled styles.

## 4. Screens updated

| Screen | File | Notes |
| --- | --- | --- |
| Session loading / unreachable | `app/_layout.tsx` | Logo + loader; `ErrorState` with retry that keeps the session; `SafeAreaProvider`, `ToastProvider`, dark status-bar icons |
| Login | `app/(auth)/login.tsx` | Expired-session notice kept; Enter on email moves to password; Enter on password submits |
| Registration | `app/(auth)/signup.tsx` | Per-field server errors and the "Please fix the highlighted fields." message kept |
| Home (temporary) | `app/(app)/index.tsx` | Profile row, link to decks, destructive sign-out `ConfirmDialog`, revoke-failed notice kept |
| Deck list (temporary) | `app/(app)/decks.tsx` | Skeleton loading, `ErrorState` retry, `EmptyState`, pull-to-refresh, `ListItem` + `Badge` rows |
| Showcase (dev only) | `app/(app)/showcase.tsx` | Every component and state; `!__DEV__` renders a redirect home, and the Home link is rendered only when `__DEV__` |

The showcase route file exists in production bundles, but it is never linked there and redirects. If it
should be absent from the bundle entirely, that needs a build-time exclusion (not done).

## 5. Dependencies added

`@expo/vector-icons` (single icon library) and `react-native-svg` (the logo). Versions in `package.json`:
`@expo/vector-icons ^15.0.2`, `react-native-svg 15.16.0`; `expo-doctor` reports no version mismatches. `react-native-safe-area-context` and Quicksand (`@expo-google-fonts/quicksand`)
were already present. No UI framework or gesture library was added.

## 6. Files

Created: `mobile/src/theme/{colors,typography,layout,index}.ts` (theme was extended from the Phase 2
version), `mobile/src/components/{Text,Icon,Logo,Divider,Button,IconButton,TextInput,Card,Badge,ListItem,
ScreenContainer,ScreenHeader,Modal,BottomSheet,Loading,States,Toast,index}` , `mobile/app/(app)/showcase.tsx`,
`MOBILE_PHASE_3_REPORT.md`.

Modified: `mobile/app/_layout.tsx`, `mobile/app/(auth)/login.tsx`, `mobile/app/(auth)/signup.tsx`,
`mobile/app/(app)/index.tsx`, `mobile/app/(app)/decks.tsx`, `mobile/app/(app)/_layout.tsx`,
`mobile/.env.example`, `mobile/package.json` / lockfile (dependencies above), `docs/MOBILE_DEV_NETWORKING.md`.

Deleted: `mobile/src/components/ui.tsx` (replaced by the component library).

Unchanged: `mobile/src/auth/*`, `mobile/src/api/*`, `mobile/src/features/*`, `mobile/src/hooks/*`, tests,
backend and website. Existing uncommitted work elsewhere in the repository was left alone.

## 7. Verification (commands actually run, in `mobile/`)

| Command | Result |
| --- | --- |
| `npx tsc --noEmit` | passes, no errors |
| `npm test` (jest) | 3 suites, 36 tests passed |
| `npx expo-doctor` | 20/20 checks passed |
| `npx expo export --platform android --platform ios` (with a placeholder `EXPO_PUBLIC_API_URL`) | both Hermes bundles built; output deleted afterwards |

Not verified:

- **No device, emulator or simulator was run**, so layout, safe areas, keyboard behaviour with the form
  open, Android back-button dismissal of overlays, status-bar appearance, font scaling at large sizes and
  screen-reader behaviour are implemented by construction but unchecked on screen.
- **Live auth and deck retrieval were not re-tested against a backend.** The auth controller, API client
  and `useDecks` query are unchanged and their 36 unit tests pass, but the end-to-end flow (login, restore,
  logout, deck list through ngrok) should be exercised by hand.
- The ngrok steps in the networking doc were written from ngrok's documented behaviour and not run.
- There are no component rendering tests: the jest setup in this project is logic-only.

## 8. Remaining issues

- Manual pass on a real Android and iOS device (keyboard overlap on the signup form, notch/gesture-bar
  insets, large font scale) is the main outstanding check.
- The ngrok free-tier browser interstitial may require an `ngrok-skip-browser-warning` header from the app
  in development; not confirmed.
- The `Notice`/`Badge` tones and a few `colors` entries could be pruned if unused after Phase 4.
- Native stack header is kept for the signed-in area; it will be replaced when tab navigation arrives.

## 9. Readiness for Phase 4

Ready from the design-system side: tokens, components, safe-area/keyboard handling and feedback patterns
exist for the dashboard and bottom-tab navigation. Before starting Phase 4, run the app on a device through
the ngrok URL, confirm login, session restore, logout and the deck list, then build tabs on `ScreenContainer`
and `ListItem`.
