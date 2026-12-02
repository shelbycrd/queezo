export const spacing = { xxs: 2, xs: 4, sm: 8, md: 16, lg: 24, xl: 32, xxl: 48 } as const;
export const radius = { sm: 12, md: 20, lg: 28, pill: 999 } as const;

/** Component sizes. `touch` is the minimum interactive target (Apple 44pt, Material 48dp). */
export const sizes = {
  touch: 48,
  control: 52,
  iconButton: 48,
  icon: 22,
  iconSmall: 18,
  badgeHeight: 26,
  avatar: 56,
  maxContentWidth: 560,
  hairline: 1,
} as const;

export const shadows = {
  none: { shadowOpacity: 0, elevation: 0 },
  card: { shadowColor: '#4a6ca0', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 12, elevation: 2 },
  raised: { shadowColor: '#4a6ca0', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.16, shadowRadius: 20, elevation: 8 },
} as const;

export const motion = { fast: 120, base: 200 } as const;
