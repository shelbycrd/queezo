import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Icon, Text } from '../../components';
import { colors, radius, sizes, spacing, toneFor } from '../../theme';
import { formatTime, fromApiTime, type TimeFormat } from '../schedule/logic';
import { PRIORITIES, STATUSES, TYPES, URGENCY_LABELS, dateLabel, urgency, type Deadline } from './logic';

const urgencyTone = { overdue: 'danger', today: 'danger', soon: 'info', upcoming: 'neutral' } as const;

export function deadlineDueText(item: Deadline, format: TimeFormat) {
  return `${dateLabel(item.due_date)}, ${formatTime(fromApiTime(item.due_time) ?? 0, format)}`;
}

/** A deadline with its urgency, type, subject and priority. Tapping opens the editor. */
export function DeadlineRow({ item, format, now, onPress, onToggleComplete, busy }: {
  item: Deadline; format: TimeFormat; now: Date; onPress: () => void; onToggleComplete?: () => void; busy?: boolean;
}) {
  const level = urgency(item, now);
  const tone = toneFor(item.subject?.color);
  const done = item.status === 'completed';
  return (
    <View style={[styles.row, { borderLeftColor: item.subject ? tone.tone : colors.lineStrong }]}>
      {onToggleComplete ? (
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel={done ? `Reopen ${item.title}` : `Mark ${item.title} complete`}
          accessibilityState={{ checked: done, disabled: !!busy }}
          disabled={busy}
          onPress={onToggleComplete}
          hitSlop={8}
          style={styles.check}
        >
          <Icon name={done ? 'checkmark-circle' : 'ellipse-outline'} size={sizes.icon + 4} color={done ? colors.successText : colors.primary} />
        </Pressable>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${item.title}, ${TYPES[item.type]}, due ${deadlineDueText(item, format)}${level ? `, ${URGENCY_LABELS[level]}` : ''}`}
        accessibilityHint="Opens the deadline"
        onPress={onPress}
        style={({ pressed }) => [styles.body, pressed && { opacity: 0.7 }]}
      >
        <Text variant="bodyStrong" numberOfLines={2} style={done ? { textDecorationLine: 'line-through', color: colors.muted } : null}>{item.title}</Text>
        <Text variant="caption" tone="muted">
          {TYPES[item.type]}{item.subject ? ` · ${item.subject.name}` : ''} · {deadlineDueText(item, format)}
        </Text>
        <View style={styles.badges}>
          {level ? <Badge label={URGENCY_LABELS[level]} tone={urgencyTone[level]} /> : null}
          {done ? <Badge label={item.completed_late ? 'Completed late' : 'Completed'} tone="success" /> : null}
          {item.status === 'in_progress' ? <Badge label={STATUSES.in_progress} /> : null}
          {item.priority === 'high' ? <Badge label={`${PRIORITIES.high} priority`} tone="danger" /> : null}
        </View>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, backgroundColor: colors.surface,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, borderLeftWidth: 4, padding: spacing.sm,
  },
  check: { width: sizes.touch, height: sizes.touch, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: spacing.xxs, paddingVertical: spacing.xs, paddingRight: spacing.xs, minHeight: sizes.touch },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xxs },
});
