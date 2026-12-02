import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, spacing } from '../theme';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

function StateLayout({ icon, tint, title, message, children }: { icon: IconName; tint: string; title: string; message?: string; children?: ReactNode }) {
  return (
    <View style={styles.wrap}>
      <View style={[styles.badge, { backgroundColor: tint }]}><Icon name={icon} size={32} color={colors.primary} /></View>
      <Text variant="heading" style={styles.center}>{title}</Text>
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
    <StateLayout icon={icon} tint={colors.lavender} title={title} message={message}>
      {actionLabel && onAction ? <Button label={actionLabel} variant="secondary" fullWidth={false} onPress={onAction} /> : null}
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
    <StateLayout icon="cloud-offline-outline" tint={colors.errorBg} title={title} message={message}>
      {onRetry ? <Button label={retryLabel} fullWidth={false} loading={retrying} onPress={onRetry} /> : null}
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
  wrap: { alignItems: 'center', gap: spacing.sm, padding: spacing.lg },
  badge: { width: 72, height: 72, borderRadius: radius.pill, alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm },
  center: { textAlign: 'center' },
  notice: { borderWidth: 1, borderRadius: radius.sm, padding: spacing.md },
});
