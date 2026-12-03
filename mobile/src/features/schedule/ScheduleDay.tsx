import { Pressable, StyleSheet, View } from 'react-native';
import { Badge, Text } from '../../components';
import { colors, radius, spacing, toneFor } from '../../theme';
import { formatTime, roomOf, type DayEntry, type EntryState, type TimeFormat } from './logic';

/** One day's classes, with the website's live "Now / Up Next" flags when the day is today. */
export function ScheduleDayList({ entries, format, states, overlapping, onPress }: {
  entries: DayEntry[]; format: TimeFormat; states: Record<number, EntryState>; overlapping?: Set<number>;
  onPress?: (entry: DayEntry) => void;
}) {
  return (
    <View style={{ gap: spacing.sm }}>
      {entries.map((entry) => {
        const tone = toneFor(entry.subject.color);
        const state = states[entry.id];
        const room = roomOf(entry.subject, entry.meeting);
        const label = `${entry.subject.name}, ${formatTime(entry.start, format)} to ${formatTime(entry.end, format)}${room ? `, ${room}` : ''}${state === 'ongoing' ? ', now' : state === 'next' ? ', up next' : state === 'done' ? ', finished' : ''}`;
        const content = (
          <>
            <View style={styles.time}>
              <Text variant="label">{formatTime(entry.start, format)}</Text>
              <Text variant="caption" tone="muted">{formatTime(entry.end, format)}</Text>
            </View>
            <View style={{ flex: 1, gap: spacing.xxs }}>
              <Text variant="bodyStrong" style={{ fontSize: 14.5, lineHeight: 20 }} numberOfLines={2}>{entry.subject.name}</Text>
              {room ? <Text variant="caption" tone="muted" numberOfLines={1}>{room}</Text> : null}
              {overlapping?.has(entry.id) ? <Text variant="caption" tone="danger">Overlaps another class</Text> : null}
            </View>
            {state === 'ongoing' ? <Badge label="Now" tone="success" /> : state === 'next' ? <Badge label="Up Next" /> : null}
          </>
        );
        const style = [styles.row, { borderLeftColor: tone.tone, backgroundColor: tone.bg }, state === 'done' && { opacity: 0.6 }];
        return onPress ? (
          <Pressable
            key={entry.id}
            accessibilityRole="button"
            accessibilityLabel={`Edit ${label}`}
            onPress={() => onPress(entry)}
            style={({ pressed }) => [...style, pressed && { opacity: 0.8 }]}
          >
            {content}
          </Pressable>
        ) : (
          <View key={entry.id} accessible accessibilityLabel={label} style={style}>{content}</View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    // Website schedule rows: radius 16, 4px tone border, padding 10x14, 74px time column.
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16,
    borderLeftWidth: 4, minHeight: 50, borderColor: colors.line,
  },
  time: { width: 70 },
});
