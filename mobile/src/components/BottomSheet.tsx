import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal as RNModal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, sizes, spacing } from '../theme';
import { Text } from './Text';

export interface BottomSheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
}

/** Slide-up sheet on the platform Modal (no gesture library). Dismiss by backdrop, back button or the handle. */
export function BottomSheet({ visible, onClose, title, children }: BottomSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <RNModal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={[styles.wrap, { paddingLeft: insets.left, paddingRight: insets.right, paddingTop: insets.top }]} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <Pressable accessibilityLabel="Close" accessibilityRole="button" style={styles.backdrop} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: spacing.lg + insets.bottom }]} accessibilityViewIsModal>
          <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={onClose} style={styles.handleHit}>
            <View style={styles.handle} />
          </Pressable>
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
            {title ? <Text variant="heading">{title}</Text> : null}
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </RNModal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  sheet: { alignSelf: 'center', width: '100%', maxWidth: sizes.maxContentWidth, maxHeight: '80%', backgroundColor: colors.surface, borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, paddingHorizontal: spacing.lg, gap: spacing.sm, ...shadows.raised },
  handleHit: { alignSelf: 'center', height: sizes.touch, width: 96, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 44, height: 5, borderRadius: radius.pill, backgroundColor: colors.lineStrong },
  body: { gap: spacing.md, paddingVertical: spacing.sm },
});
