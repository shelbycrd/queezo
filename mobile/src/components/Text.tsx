import { Text as RNText, type TextProps as RNTextProps } from 'react-native';
import { colors, maxFontScale, type, type TextStyleName } from '../theme';

export interface TextProps extends RNTextProps {
  variant?: TextStyleName;
  tone?: 'default' | 'muted' | 'primary' | 'danger' | 'onPrimary';
}

const toneColor = {
  default: colors.ink,
  muted: colors.muted,
  primary: colors.primary,
  danger: colors.errorText,
  onPrimary: colors.onPrimary,
} as const;

/** The only place text styles are applied: screens use this instead of raw `Text`. */
export function Text({ variant = 'body', tone = 'default', style, accessibilityRole, ...props }: TextProps) {
  const isHeading = variant === 'display' || variant === 'title' || variant === 'heading';
  return (
    <RNText
      maxFontSizeMultiplier={maxFontScale}
      accessibilityRole={accessibilityRole ?? (isHeading ? 'header' : undefined)}
      style={[type[variant], { color: toneColor[tone] }, style]}
      {...props}
    />
  );
}
