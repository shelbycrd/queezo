import { View } from 'react-native';
import { colors, sizes, spacing } from '../theme';

export function Divider({ inset = false }: { inset?: boolean }) {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ height: sizes.hairline, backgroundColor: colors.line, marginLeft: inset ? spacing.md : 0 }}
    />
  );
}
