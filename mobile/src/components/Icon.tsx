import { Ionicons } from '@expo/vector-icons';
import { colors, sizes } from '../theme';

export type IconName = keyof typeof Ionicons.glyphMap;

/** Ionicons (bundled with Expo) behind one wrapper so the icon set can change in one place. */
export function Icon({ name, size = sizes.icon, color = colors.ink }: { name: IconName; size?: number; color?: string }) {
  return <Ionicons name={name} size={size} color={color} accessible={false} importantForAccessibility="no" />;
}
