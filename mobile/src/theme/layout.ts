/** Spacing scale. Screens use `md` (16) as the side gutter, matching the website's phone padding. */
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 14, lg: 20, xl: 28, xxl: 40 } as const;

/**
 * Radii from the website: segmented buttons 9, segmented track and day strip 12, inputs 17,
 * buttons 24 (a pill at control height), panels 26 on phones, deck tiles 25-30.
 */
export const radius = { xs: 9, sm: 12, input: 17, md: 20, lg: 26, xl: 30, pill: 999 } as const;

/**
 * Component sizes. `touch` is the minimum interactive target (Material 48dp, above Apple's 44pt);
 * compact visible controls reach it with `hitSlop` instead of being drawn at 48.
 */
export const sizes = {
  touch: 48,
  control: 44,
  controlSmall: 32,
  iconButton: 38,
  icon: 20,
  iconSmall: 16,
  badgeHeight: 22,
  avatar: 48,
  maxContentWidth: 560,
  hairline: 1,
} as const;

/** The website's cloud shadow (0 10px 32px #4a6ca00a) and its raised variant for sheets and dialogs. */
export const shadows = {
  none: { shadowOpacity: 0, elevation: 0 },
  card: { shadowColor: '#4a6ca0', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.06, shadowRadius: 16, elevation: 1 },
  raised: { shadowColor: '#4a6ca0', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.16, shadowRadius: 20, elevation: 8 },
} as const;

export const motion = { fast: 120, base: 200 } as const;
