export const fonts = {
  regular: 'Quicksand_500Medium',
  semibold: 'Quicksand_600SemiBold',
  bold: 'Quicksand_700Bold',
} as const;

/**
 * Text styles from the website (frontend/css/theme.css, cloud-theme.css; root 16px Quicksand 500, line-height 1.6).
 * Sizes are the website's phone sizes in px: h1 1.7rem, h2 1.18rem, home widget h2 1.02rem, body .95rem,
 * labels .83rem, hints .78rem, buttons .88rem, small buttons .77rem, badges .7rem.
 * They scale with the system font setting; `maxFontSizeMultiplier` caps layout-critical text.
 */
export const type = {
  display: { fontFamily: fonts.bold, fontSize: 27, lineHeight: 33, letterSpacing: -0.8 },
  title: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 28, letterSpacing: -0.5 },
  heading: { fontFamily: fonts.bold, fontSize: 17, lineHeight: 23 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.semibold, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.bold, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.regular, fontSize: 12.5, lineHeight: 17 },
  button: { fontFamily: fonts.bold, fontSize: 14, lineHeight: 19 },
  /** .small buttons and compact section actions (.77rem). */
  buttonSmall: { fontFamily: fonts.bold, fontSize: 12.5, lineHeight: 16 },
  /** Badges, flags, nav labels and eyebrows (.63-.7rem). */
  small: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14 },
} as const;
export type TextStyleName = keyof typeof type;

export const maxFontScale = 1.6;

/**
 * Font size for one-word labels in fixed equal columns (tab bar, Home shortcuts), so the longest label
 * ("Flashcards", about 5.3em wide in Quicksand Bold) stays on one line without an ellipsis.
 * `fontScale` is the system text-size setting; labels grow with it up to 1.3x while they still fit.
 */
export function fittedLabelSize(available: number, fontScale = 1, max = 10.5, min = 8.5) {
  const scale = Math.min(Math.max(fontScale, 1), 1.3);
  return Math.max(min, Math.min(max, available / (5.3 * scale)));
}
