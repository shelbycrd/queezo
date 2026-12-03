import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

function StateLayout({ icon, tint, ink, title, message, children, boxed }: { icon: IconName; tint: string; ink: string; title: string; message?: string; children?: ReactNode; boxed?: boolean }) {
  return (
    <View style={[styles.wrap, boxed && styles.boxed]}>
      <View style={[styles.badge, { backgroundColor: tint }]}><Icon name={icon} size={25} color={ink} /></View>
      <Text variant="heading" style={[styles.center, { fontSize: 16 }]}>{title}</Text>
      {message ? <Text tone="muted" style={styles.center}>{message}</Text> : null}
      {children}
    </View>
  );
}

export interface EmptyStateProps {
  title: string;
  message?: string;
  icon?: IconName;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, message, icon = 'albums-outline', actionLabel, onAction }: EmptyStateProps) {
  return (
    <StateLayout icon={icon} tint={colors.emptyIconBg} ink={colors.emptyIconInk} title={title} message={message} boxed>
      {actionLabel && onAction ? <Button label={actionLabel} variant="secondary" size="small" fullWidth={false} onPress={onAction} /> : null}
    </StateLayout>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  retrying?: boolean;
}

export function ErrorState({ title = 'Something went wrong', message, onRetry, retryLabel = 'Try again', retrying }: ErrorStateProps) {
  return (
    <StateLayout icon="cloud-offline-outline" tint={colors.errorBg} ink={colors.errorText} title={title} message={message}>
      {onRetry ? <Button label={retryLabel} size="small" fullWidth={false} loading={retrying} onPress={onRetry} /> : null}
    </StateLayout>
  );
}

/** Inline banner for form-level errors and notices. */
export function Notice({ message, tone = 'error' }: { message: string | null; tone?: 'error' | 'info' }) {
  if (!message) return null;
  const error = tone === 'error';
  return (
    <View
      accessibilityRole={error ? 'alert' : undefined}
      accessibilityLiveRegion="polite"
      style={[styles.notice, { backgroundColor: error ? colors.errorBg : colors.infoBg, borderColor: error ? colors.errorLine : colors.lineStrong }]}
    >
      <Text variant="caption" style={{ color: error ? colors.errorText : colors.infoText }}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', gap: 6, paddingHorizontal: spacing.md, paddingVertical: spacing.lg },
  // The website's .empty-state: translucent white, dashed #cad9f0 border, radius 28; 50px icon tile, radius 19.
  boxed: { backgroundColor: colors.emptyBg, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.emptyBorder, borderRadius: 28, paddingVertical: 28 },
  badge: { width: 50, height: 50, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.xs },
  center: { textAlign: 'center' },
  notice: { borderWidth: 1, borderRadius: radius.sm, paddingHorizontal: 12, paddingVertical: 10 },
});
