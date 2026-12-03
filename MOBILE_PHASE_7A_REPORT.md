# Queezo Mobile — Phase 7A: Global UI and Website Design Parity

The goal was to bring the mobile app's visual identity in line with the website, which is the source of truth. This phase changed UI and presentation only. No backend, API, schema, authentication, business-logic or website file was changed. Nothing was committed or pushed.

## How the comparison was made

- **Website reference.** I read the website source directly:
  - `frontend/css/cloud-theme.css`, `theme.css`, `styles.css`, `schedule.css`, `profiles.css`
  - `frontend/src/App.vue`, `DashboardView.vue`, `DecksView.vue`, `ProfileView.vue`, `AchievementBadge.vue`
  - `frontend/js/icons.js`

  The website's phone layout (`@media (max-width: 760px)`) was the main reference. I also ran the website in a disposable Docker Compose project (`queezo-p7`, port 18080), seeded it with synthetic accounts and data, and screenshotted its phone layout in the built-in browser at 375×812.
- **Mobile preview.** The app ran as a web build through Metro (`expo start --web`) behind a local same-origin proxy pointed at the disposable API. I captured before and after screenshots at 375×812 and 320×640.
- **Limits of the preview.** It is react-native-web, so it only approximates the native app. See [What was not verified](#what-was-not-verified). No Android or iOS device or simulator was used.

## 1. Website design audit findings

| Area | Website (source of truth) | Mobile before |
|---|---|---|
| Base type | Quicksand 500, 16px root, body ~.95rem, line-height 1.6, ink `#435572`, muted `#60738f` | 16px body, 30px display, 24px title |
| Headings | h1 1.7rem on phones (letter-spacing −.035em); h2 1.18rem; Home widget h2 1.02rem; Home greeting `#4f78c2`, wraps (`overflow-wrap: anywhere`) | Greeting in ink, clamped to 2 lines and truncated |
| Primary button | `#4c73c4`, radius 24, padding 12×21, .88rem 700, 3px `#345aa5` "lip" shadow; pressed: translateY 2px | Flat pill, 52px tall, 16px label |
| Secondary button (`.secondary`) | White, text `#526c96`, border `#dbe6f8` | Lavender fill, primary text |
| Danger button (`.danger`) | White, text `#a34f60`, border `#efd7de` | Same, but 52px |
| Small button (`.small`) | .77rem, padding 8×13 | Did not exist; section actions were full-size |
| Inputs | Fill `#f6f9ff`, border `#dce6f5`, radius 17, padding 12×15; focus: white with `#7a9fde`; labels `#53647f` 700 .83rem | White, radius 12, 52px, muted 14px label, 2px focus border |
| Panels | White, border `#e4ebf8`, radius 26 on phones (28 on desktop), cloud shadow `0 10px 32px #4a6ca00a` | Radius 20, heavier shadow, 16px padding |
| Badge | Radius 20, .7rem 700, `#4d6e9b` on `#edf4ff`, padding 5×9 | 13px caption on 26px-tall pills |
| Segmented control (`schedule.css`) | Track `#e9f0f9` radius 12, padding 3; 32px buttons radius 9, .78rem; active white with `#4f7fca` text and a soft shadow | Fully rounded pills with a solid blue active state |
| Day strip | Track `#f2f6ff` radius 16; equal buttons; selected white; dot under today | Horizontal scroll of 40px pill chips |
| Day chips (`.day-chip`) | Radius 14, border `#d6e2f5`, `#6980a6` .78rem 700; selected `#6b97e0` | Pill, 40px, ink text |
| Schedule rows | Radius 16, 4px tone border on the left, padding 10×14, 74px time column, Now and Next flags | Radius 20, 16px padding |
| Empty state | `#ffffffb3`, 1px dashed `#cad9f0`, radius 28; 50px icon tile (radius 19, `#e9f2ff`, `#5b86cb`) | 72px round tint, no container |
| Icon button | 37px circle | 48px |
| Study streak | Number 2.4rem 800 in `#517bc5` with a .85rem unit; 29px week dots (`#edf3ff`/`#e0e9f7`, studied `#e2edfc` with a book icon `#759cce`); counts row with a top border | 30px ink number, 32px dots filled solid blue |
| Phone nav | 5 columns, items min-height 54, radius 17, .63rem 700 labels, 19px line icons; active `#4c73c4` fill with white text; "My Profile" uses the avatar | 12px semibold labels, Ionicons, tint-only active state, labels clipped |
| Phone header | 36px cloud + "Queezo" 1.28rem 600 in `#5685d0` | 44px logo, a "Queezo" caption above the greeting |
| Icons | Own line set: 24px viewBox, 1.8 stroke, round caps (home, flashcards, gwa, schedule, deadlines, pomodoro, friends, book) | Ionicons throughout |
| Achievements | Pastel medallions with one tint per badge (`AchievementBadge.vue`), locked state greyed with a lock; list item 42px badge, `#3f5f99` title, 6px `#8fb0e0` progress | Text pills with a 🏆 emoji |
| Home order (phone) | Greeting → Class Schedule → Upcoming Deadlines → Explore Public Decks → Study Streak → Friends | Header → invitations → Study Streak → shortcuts → schedule → deadlines → Friends → Explore |
| Dialogs | `<dialog>` shells: `.study-options-dialog` and `.card-import-dialog` use radius 26 (`.create-deck-dialog` 32), padding 25, shadow `0 24px 80px #20395930`, backdrop `#344b755c` with a 3px blur | Modal and BottomSheet already use radius 26 (`radius.lg`) and the raised shadow. **Changed:** backdrop now `#344b755c`. **Differs:** no backdrop blur (React Native has no cheap equivalent); BottomSheet is a mobile-only shape |
| Dropdowns | Native `<select>` plus `.account-menu` popover | SelectField opens an OptionSheet. The field now matches the website inputs; the sheet uses the dialog shell. Not otherwise changed |
| Notices and toasts | `.notice` and `.inline-error` radius 20; the Pomodoro alert is a floating radius-26 card with shadow `0 10px 35px #43557226` | **Differs:** Notice keeps radius 12, not the website's 20; only its padding was tightened. Toast (radius 20, raised shadow) was **not changed** |
| Loading | `LoadingSkeleton.vue` placeholders shaped like the content, plus a spinner (`quiet-spin`) | Skeleton and SkeletonList (radius 20 cards, `#dde7f8` bars) and an ActivityIndicator. **Not changed**; they pick up the new spacing |
| Animation and feedback | Button press `translateY(2px)` with a shrinking lip; hover tints; small entrance animations (`friends-pop-in`, `welcome-cloud-bob`) | **Changed:** primary buttons now compress their lip on press, and pressed tints follow the website's hover colors. Entrance animations were not ported. Haptics and sounds from Phase 6 are unchanged |

**The floating grey gear icon.** It is not a Queezo component: nothing in `mobile/` renders a floating gear. It is the Expo Go / development-build developer-tools button, so per the brief it was left in place. It does not appear in release builds.

## 2. Design tokens updated (`mobile/src/theme/`)

Values changed, and new keys were added. No token was renamed, so existing call sites keep working.

- **`typography.ts`**
  - display 27/33 (−0.8 tracking); title 22/28; heading 17/23; body 15/22; label 13 bold; caption 12.5/17; button 14 bold.
  - New: `buttonSmall` (12.5) and `small` (11, badges and nav labels).
  - New helper `fittedLabelSize(available, fontScale)`. It sizes one-word labels in equal columns so "Flashcards" never truncates. It follows the system text size up to 1.3×.
- **`layout.ts`**
  - spacing `md` 16→14, `lg` 24→20, `xl` 32→28, `xxl` 48→40.
  - radius adds `xs` 9, `input` 17 and `xl` 30; `lg` is now 26 (the website's phone panel).
  - sizes: `touch` stays **48** (the minimum hit area, Material 48dp); `control` 52→44, new `controlSmall` 32, `iconButton` 48→38, `icon` 22→20, `iconSmall` 18→16, `badgeHeight` 26→22, `avatar` 56→48. Small buttons and icon buttons are drawn compact and reach 48 through `hitSlop`.
  - `shadows.card` softened to match the cloud shadow.
- **`colors.ts`**: the dialog `overlay` is now the website's backdrop (`#344b755c`). It also adds the website's component colors:
  - primary lip, link, brand, greeting
  - label ink, secondary ink, button border
  - input fill, border and focus
  - panel border, badge ink and background
  - segmented track, ink and active; day-strip track
  - empty-state fill, border and icon colors
  - streak and week-dot colors
  - Now and Next flags, progress and progress track, achievement ink

## 3. Components redesigned (`mobile/src/components/`)

- **Button**
  - Primary has the website's 3px `#345aa5` lip, which compresses when pressed.
  - `secondary`/`outline` follow the website's `.secondary`; `destructive` follows `.danger`; disabled is opacity .48.
  - New `size="small"` (the website's `.small`), drawn at 32px with `hitSlop` so the touch target stays 44px.
  - Labels wrap rather than truncate.
- **TextInput**: website input fill, border, radius, padding and focus. Labels in `#53647f`. New `hideLabel` keeps the label for screen readers only, like the website's `sr-only` search labels.
- **Card**: website panel, with radius 26, border `#e4ebf8` and lighter padding.
- **Badge**: website `.badge` (11px bold, radius 20). Success uses the website's "Now" green.
- **IconButton**: 38px circle with `hitSlop` to a 44px target.
- **Controls**
  - SegmentedControl: the website's segmented control, white when active.
  - Chip: `.day-chip`.
  - New **DayStrip**: the website's schedule day strip, with the today dot.
  - ProgressBar: 6px `#8fb0e0` on `#e6eef9`.
  - SelectField: matches inputs.
  - Stat: compact, with the value in streak blue.
  - SectionTitle: widget h2 size; the minimum height is no longer 48.
  - ToggleRow: smaller switch.
- **States**: EmptyState is the website's dashed `.empty` box with a 50px icon tile and a small action. ErrorState actions are small.
- **ListItem**: tighter rows with a 36px icon tile in the website's empty-icon colors, and a new `leading` slot for custom icons.
- **ScreenContainer**: 16px gutters (the website's phone padding) and 14px between panels.
- **New QueezoIcon**: the website's own line icons (from `App.vue` and `js/icons.js`).
  - Ported: home, flashcards, gwa, schedule, deadlines, pomodoro, friends, book.
  - Mobile-only: a matching "tools" grid icon. The website has no Tools hub, so this one is drawn in the same style.
- **New AchievementBadge**: a direct port of `AchievementBadge.vue` and its `profiles.css` palettes: deck master, studious, hoster, default, and locked with a lock badge.

## 4. Screens updated

- **Bottom navigation**: the five tabs are kept, styled as the website's phone nav.
  - Rounded 17px items with a filled `#4c73c4` active item and white label.
  - The website's line icons; Profile shows the user's avatar, as the website's "My Profile" does.
  - Labels are sized from the screen width with `fittedLabelSize`, so "Flashcards" stays whole at 320px **in the web preview**. The width allowance includes react-native-web's 5px item padding. If native item padding differs, the margin is small (about 2%), so check this on a device.
  - Before this phase, the labels were clipped at the bottom of the bar. The bar is now sized for 54px-style items plus the safe-area inset.
- **Home**
  - Website phone header: 36px cloud and "Queezo" in `#5685d0`, plus search and the avatar.
  - The greeting is its own line in `#4f78c2` and wraps. This fixes the truncation ("Good afternoon…").
  - Five equal shortcut tiles with the website's nav icons and single-line labels. This fixes the uneven grid, the oversized full-width GWA tile and mid-word label breaks.
  - Sections follow the website's phone order: Class Schedule (with the website day strip), Upcoming Deadlines, Explore Public Decks, Study Streak, Friends. Reminders and room invitations stay at the top because they need action.
  - Study Streak matches the website: blue number, 29px outlined dots with a book icon on studied days, and a counts row with a top border. The card is considerably shorter.
  - Section actions ("Full schedule", "View all", "All", "Study", "Join", "Decline") are small buttons.
  - The visible "Search public decks" label, a duplicate of the placeholder, is screen-reader-only.
  - **"Apparent overlap"**: I scrolled to the end of Home at 375×812. The last card clears the tab bar and nothing overlaps. The old heavy shadows and 16px gaps made stacked cards read as overlapping; the website-weight shadow and 14px gaps remove that effect.
- **Flashcards**
  - The native "Flashcards" header and the in-page "Your Decks" duplicated each other. The tab now uses the website's page heading: "Your Decks" with the deck count, and Create Deck beside it instead of as a full-width bar.
  - The search label is screen-reader-only, and spacing is tighter.
- **Tools**: website nav icons, a caption-size intro, compact rows.
- **Social**
  - Website segmented control; "Send request" sits inline with the username field.
  - Request, invitation and room actions are small buttons. Accept and Decline wrap together on narrow screens.
  - Empty-text captions; smaller avatars and presence dots.
- **Profile**
  - Name in the website's `#537dce` semibold; avatar 68.
  - Edit profile, Account and Share are small buttons.
  - Interest tags use the website badge.
  - Achievements show the website medallions (locked or earned) instead of emoji pills.
  - The stacked full-width settings buttons became one compact list (Sounds & notifications, Search, and the dev-only showcase). Sign out is a centered danger button.
  - "Export everything (JSON)" is secondary.
- **Achievements**: the website's achievement list, with 42px medallion, `#3f5f99` title, description, earned date and 6px progress bar, inside one panel.
- **Other screens**: the token and component changes carry through to every screen.
  - Spot-checked at 375×812: deck detail, study options sheet, a Classic study session, Pomodoro, GWA Calculator, Deadline Tracker, Class Schedule and sign-in.
  - Class Schedule's per-day "Add class" became a small button. Schedule rows match the website's row geometry.

## 5. Website-to-mobile visual differences (intentional)

- **Home shortcuts are mobile-only.** The website reaches these pages from its nav. They are styled as the website's nav items.
- **Tools tab and icon.** The website has no Tools hub. The grid icon is drawn in the website's icon style.
- **Explore Public Decks** is a list of rows rather than the website's horizontal deck-tile carousel. Rows are easier to scan and tap on a phone.
- **Profile "Settings"** on the website opens a dialog. Mobile keeps its existing Edit profile and Account routes, styled as website buttons.
- **Navigation** is a bottom tab bar, not the website's top grid nav plus floating profile pill. The item styling is the website's.
- **Ionicons** are still used inside screens: actions, chevrons, inline status. The website's own icon set only covers navigation and a few glyphs.
- **The heading on the Flashcards tab** is 24px rather than the website's 27px, so it fits beside Create Deck on 320px screens.

## 6. Files modified (all under `mobile/`)

- **Theme**: `src/theme/colors.ts`, `typography.ts`, `layout.ts`, `index.ts`
- **Components**
  - Changed: `Button.tsx`, `TextInput.tsx`, `Card.tsx`, `Badge.tsx`, `IconButton.tsx`, `Controls.tsx`, `States.tsx`, `ListItem.tsx`, `ScreenContainer.tsx`, `index.ts`
  - New: `QueezoIcon.tsx`, `AchievementBadge.tsx`
- **Screens**
  - Tabs: `app/(app)/(tabs)/_layout.tsx`, `index.tsx`, `flashcards.tsx`, `tools.tsx`, `social.tsx`, `profile.tsx`
  - Other: `app/(app)/achievements.tsx`, `app/(app)/schedule.tsx`, `app/(app)/deck/[id].tsx` (search label only)
- **Features (presentation only)**: `src/features/social/HomeSocial.tsx`, `src/features/social/ProfileView.tsx`, `src/features/schedule/ScheduleDay.tsx`

Unchanged: `package.json`, `package-lock.json` (byte-identical to pre-phase copies), the website (`frontend/`), the backend, the database, and docs.

## 7. Test results (commands actually run, after cleanup, on the delivered tree)

The last edits were restoring `sizes.touch` to 48, `ListItem` to `touch + 4` and the dialog backdrop color. They were made after the preview stack was removed, so they are covered by the checks below but were not screenshot-verified.

| Command (in `mobile/`) | Result |
|---|---|
| `npx tsc --noEmit` | Passed (exit 0) |
| `npx jest` | 12 suites, **114 / 114 tests passed** |
| `npx expo-doctor` | 19/20, the same count as Phase 6. The one failure is a patch mismatch, now reported only for `expo-router` (58.0.33 installed from the lockfile, ~58.0.34 expected). Phase 6 listed `expo`, `expo-file-system` and `expo-router`. This phase did not change any dependency. |
| `npx expo export --platform android --platform ios` | Succeeded: Android and iOS Hermes bundles (4 MB each), written to a scratch directory |

No backend or website tests were run, because neither changed in this phase.

## What was not verified

- **No native device, emulator or simulator.** All screenshots came from a react-native-web preview, so these native details remain unverified:
  - Native font rendering.
  - iOS shadows and Android elevation.
  - The feel of `hitSlop` touch targets.
  - Safe-area insets on notched devices. The tab bar height uses the real inset, but it was 0 in the preview.
  - `adjustsFontSizeToFit` on the Home shortcut and segmented-control labels. It is a no-op on web. Tab labels do not use it; they rely only on the width-based `fittedLabelSize`, which was checked at 320 and 375px in the web preview.
- **Large system font sizes** were not exercised. The web preview always reports `fontScale` 1. The code caps nav and shortcut labels at 1.3× and leaves body text on the existing 1.6× cap.
- **The Expo Go gear** was identified from the code (no Queezo component renders it), not by inspecting a device.

## Remaining visual issues and follow-ups

- **Web-only warning on deck detail.** The deck screen's card rows nest edit and delete buttons inside a pressable card, so React logs "`<button>` cannot contain a nested `<button>`". That's a web-DOM warning about structure that predates this phase. Native is unaffected.
- **Pills still in use.** Pomodoro's Study / Short break / Long break pills and the deck-detail sort chips still use the chip style. They now follow the website's `.day-chip` look, but the website's Pomodoro mode switch was not compared in detail.
- **Room screens** (lobby, question, results) were not opened in the preview. Starting a room creates server state. They inherit the new tokens and components only.
- **Another dev server was running during dependency restoration. Restart it.**
  - While I restored `node_modules`, a separate `expo start --clear` was running from `mobile/`. I did not start it; it was possibly yours or Codex's.
  - `npm ci` first removed part of `node_modules`, then failed on a file that server held open (`lightningcss.win32-x64-msvc.node`). The follow-up `npm install` rebuilt the tree from the unchanged lockfile (about 283 added, 419 changed, 14 removed) while that server kept running.
  - The tree is now complete and every check above passed on it. That server, though, still has modules loaded from before the reinstall, so restart it.
  - After it stops, delete the leftover staging folder `mobile/node_modules/.lightningcss-win32-x64-msvc-t6iyVBYj` (harmless).

## Temporary verification artifacts (all removed)

- `mobile/src/auth/storage.web.ts`: a web-only session shim. It was needed because SecureStore has no web implementation. Deleted.
- `react-native-web`: installed with `--no-save`. Removed by reinstalling from the unchanged lockfile, after the temporary install had pruned some peer packages such as `@react-native/jest-preset`. Both manifests were verified byte-identical afterwards.
- Disposable Compose project `queezo-p7`: containers, network, the `queezo-p7_queezo_data` volume and the `queezo-p7-*` images were removed. The main `queezo_queezo_data` volume and the other projects' volumes were not touched.
- Metro (port 8091) and the preview proxy (port 19006) were stopped. The synthetic seed script and credentials remain only in the session scratchpad, outside the repository.
