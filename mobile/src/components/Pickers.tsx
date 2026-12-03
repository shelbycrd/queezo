import { useState } from 'react';
import { Pressable, StyleSheet, TextInput as RNTextInput, View } from 'react-native';
import { SvgUri } from 'react-native-svg';
import { monthDays, monthLabel, shiftMonth } from '../features/deadlines/logic';
import type { Period, TimeFormat } from '../features/schedule/logic';
import { colors, maxFontScale, radius, sizes, spacing, type } from '../theme';
import { SegmentedControl } from './Controls';
import { Icon } from './Icon';
import { IconButton } from './IconButton';
import { Text } from './Text';

const AVATARS = ['dog', 'cat', 'chicken', 'duck', 'fox', 'panda', 'cow', 'hamster', 'fish', 'octopus'];

/** The website's profile animal, loaded from the same static asset. Falls back to an icon offline. */
export function Avatar({ baseUrl, avatar, size = sizes.avatar }: { baseUrl: string; avatar: string | null | undefined; size?: number }) {
  const [failed, setFailed] = useState(false);
  const name = AVATARS.includes(avatar ?? '') ? avatar : 'cat';
  return (
    <View style={[styles.avatar, { width: size, height: size }]} accessibilityRole="image" accessibilityLabel="Profile avatar">
      {failed ? (
        <Icon name="person" size={size * 0.55} color={colors.primary} />
      ) : (
        <SvgUri uri={`${baseUrl}/assets/profile/${name}.svg`} width={size} height={size} onError={() => setFailed(true)} />
      )}
    </View>
  );
}

const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Month grid, Monday first. `marks` counts items per YYYY-MM-DD day. */
export function MonthCalendar({ month, onMonthChange, selected, onSelect, marks, today }: {
  month: string; onMonthChange: (month: string) => void; selected: string | null; onSelect: (day: string) => void;
  marks?: Map<string, { count: number; color?: string | null }>; today: string;
}) {
  const { weeks } = monthDays(month);
  return (
    <View style={{ gap: spacing.sm }}>
      <View style={styles.calendarHeader}>
        <IconButton icon="chevron-back" label="Previous month" onPress={() => onMonthChange(shiftMonth(month, -1))} />
        <Text variant="bodyStrong" style={{ flex: 1, textAlign: 'center' }} accessibilityLiveRegion="polite">{monthLabel(month)}</Text>
        <IconButton icon="chevron-forward" label="Next month" onPress={() => onMonthChange(shiftMonth(month, 1))} />
      </View>
      <View style={styles.weekRow} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {WEEK.map((day) => <Text key={day} variant="caption" tone="muted" style={styles.weekLabel}>{day}</Text>)}
      </View>
      {weeks.map((week, index) => (
        <View key={index} style={styles.weekRow}>
          {week.map((day, column) => {
            if (!day) return <View key={column} style={styles.dayCell} />;
            const mark = marks?.get(day);
            const isSelected = day === selected;
            const isToday = day === today;
            return (
              <Pressable
                key={day}
                accessibilityRole="button"
                accessibilityLabel={`${day}${isToday ? ', today' : ''}${mark?.count ? `, ${mark.count} item${mark.count === 1 ? '' : 's'}` : ''}`}
                accessibilityState={{ selected: isSelected }}
                onPress={() => onSelect(day)}
                style={[styles.dayCell, styles.day, isToday && styles.today, isSelected && styles.selected]}
              >
                <Text variant="label" style={{ color: isSelected ? colors.onPrimary : colors.ink }}>{Number(day.slice(8))}</Text>
                {mark?.count ? (
                  <View style={[styles.dot, { backgroundColor: isSelected ? colors.onPrimary : mark.color ?? colors.primary }]} />
                ) : <View style={styles.dotSpace} />}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** Typed time entry in the account's 12H/24H format. AM/PM shows only in 12-hour mode. */
export function TimeField({ label, text, period, format, onChange, error, placeholder }: {
  label: string; text: string; period: Period; format: TimeFormat;
  onChange: (value: { text: string; period: Period }) => void; error?: string | null; placeholder?: string;
}) {
  return (
    <View style={{ gap: spacing.xs, flex: 1 }}>
      <Text variant="label" tone="muted">{label}</Text>
      <View style={styles.timeRow}>
        <RNTextInput
          accessibilityLabel={label}
          accessibilityHint={format === '24h' ? 'Hours and minutes, 00:00 to 23:59' : 'Hours and minutes, 1:00 to 12:59'}
          value={text}
          onChangeText={(value) => onChange({ text: value, period })}
          placeholder={placeholder ?? (format === '24h' ? '13:30' : '01:30')}
          placeholderTextColor={colors.muted}
          keyboardType="numbers-and-punctuation"
          maxLength={5}
          maxFontSizeMultiplier={maxFontScale}
          style={[styles.timeInput, type.body, error ? { borderColor: colors.errorLine, borderWidth: 2 } : null]}
        />
        {format === '12h' ? (
          <View style={{ width: 120 }}>
            <SegmentedControl
              label={`${label} AM or PM`}
              options={[{ value: 'AM', label: 'AM' }, { value: 'PM', label: 'PM' }]}
              value={period}
              onChange={(next) => onChange({ text, period: next })}
            />
          </View>
        ) : null}
      </View>
      {error ? <Text variant="caption" tone="danger">{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: { borderRadius: radius.pill, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  calendarHeader: { flexDirection: 'row', alignItems: 'center' },
  weekRow: { flexDirection: 'row' },
  weekLabel: { flex: 1, textAlign: 'center' },
  dayCell: { flex: 1, aspectRatio: 1, maxHeight: 52 },
  day: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, gap: 2 },
  today: { borderWidth: 1, borderColor: colors.focus },
  selected: { backgroundColor: colors.primary },
  dot: { width: 6, height: 6, borderRadius: 3 },
  dotSpace: { height: 6 },
  timeRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  timeInput: {
    flex: 1, minHeight: sizes.control, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line,
    backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.md,
  },
});
