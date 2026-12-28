import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal as RNModal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, sizes, spacing } from '../theme';
import { Button } from './Button';
import { Text } from './Text';

export interface ModalProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  children?: ReactNode;
  footer?: ReactNode;
}

/** Centered dialog. Backdrop tap and the Android back button both call `onClose`. */
export function Modal({ visible, onClose, title, children, footer }: ModalProps) {
  const insets = useSafeAreaInsets();
  return (
    <RNModal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.wrap}>
        <Pressable accessibilityLabel="Dismiss" accessibilityRole="button" style={styles.backdrop} onPress={onClose} />
        <View pointerEvents="box-none" style={[styles.safe, { marginTop: insets.top, marginBottom: insets.bottom, marginLeft: insets.left, marginRight: insets.right }]}>
          <ScrollView style={styles.dialog} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled" accessibilityViewIsModal>
            <Text variant="heading">{title}</Text>
            {children}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </RNModal>
  );
}

export interface ConfirmDialogProps {
  visible: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  destructive?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ visible, title, message, confirmLabel, cancelLabel = 'Cancel', destructive, loading, onConfirm, onCancel }: ConfirmDialogProps) {
  return (
    <Modal
      visible={visible}
      title={title}
      onClose={loading ? () => undefined : onCancel}
      footer={
        <>
          <Button label={confirmLabel} variant={destructive ? 'destructive' : 'primary'} loading={loading} onPress={onConfirm} />
          <Button label={cancelLabel} variant="outline" disabled={loading} onPress={onCancel} />
        </>
      }
    >
      <Text tone="muted">{message}</Text>
    </Modal>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  safe: { flex: 1, justifyContent: 'center', padding: spacing.lg },
  backdrop: { ...StyleSheet.absoluteFill, backgroundColor: colors.overlay },
  body: { padding: spacing.lg, gap: spacing.md },
  dialog: { flexGrow: 0, alignSelf: 'center', width: '100%', maxWidth: sizes.maxContentWidth, backgroundColor: colors.surface, borderRadius: radius.lg, ...shadows.raised },
  footer: { gap: spacing.sm, marginTop: spacing.sm },
});
