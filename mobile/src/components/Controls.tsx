import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { colors, radius, sizes, spacing } from '../theme';
import { BottomSheet } from './BottomSheet';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export interface Option<T extends string> { value: T; label: string }

/** Two-to-four mutually exclusive choices (12H/24H, List/Calendar, timer modes). */
export function SegmentedControl<T extends string>({ options, value, onChange, label, disabled }: {
  options: readonly Option<T>[]; value: T; onChange: (value: T) => void; label: string; disabled?: boolean;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.segmented}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: selected, selected, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => !selected && onChange(option.value)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.segment, selected && styles.segmentOn]}
          >
            <Text variant="label" maxFontSizeMultiplier={1.6} style={{ color: selected ? colors.segmentedActive : colors.segmentedInk, textAlign: 'center', fontSize: 12 }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Toggleable pill. Used for filters, weekday pickers and quick presets. */
export function Chip({ label, selected, onPress, icon, accent, disabled, accessibilityLabel }: {
  label: string; selected?: boolean; onPress?: () => void; icon?: IconName; accent?: string; disabled?: boolean; accessibilityLabel?: string;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      disabled={disabled || !onPress}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [
        styles.chip,
        selected && { backgroundColor: colors.primaryPressed, borderColor: colors.primaryPressed },
        accent && !selected ? { borderColor: accent } : null,
        pressed && !selected && { backgroundColor: colors.lavender },
        disabled && { opacity: 0.5 },
      ]}
    >
      {icon ? <Icon name={icon} size={14} color={selected ? colors.onPrimary : colors.secondaryInk} /> : null}
      <Text variant="label" style={{ color: selected ? colors.onPrimary : colors.secondaryInk, fontSize: 12.5 }}>{label}</Text>
    </Pressable>
  );
}

export function ChipRow({ children }: { children: ReactNode }) {
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>{children}</ScrollView>;
}

export function ProgressBar({ value, max, label, color = colors.progress }: { value: number; max: number; label: string; color?: string }) {
  const ratio = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(ratio * 100) }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: color }]} />
    </View>
  );
}

/** A labelled field that opens a sheet of choices: the touch version of a <select>. */
export function SelectField<T extends string>({ label, value, options, onChange, placeholder = 'Choose…', disabled }: {
  label: string; value: T | ''; options: readonly Option<T>[]; onChange: (value: T) => void; placeholder?: string; disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const current = options.find((option) => option.value === value);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" style={{ color: colors.labelInk }}>{label}</Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${current?.label ?? placeholder}`}
        accessibilityHint="Opens a list of choices"
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.select, pressed && { backgroundColor: colors.surfaceMuted }, disabled && { opacity: 0.5 }]}
      >
        <Text style={{ flex: 1 }} tone={current ? 'default' : 'muted'}>{current?.label ?? placeholder}</Text>
        <Icon name="chevron-down" size={sizes.iconSmall} color={colors.muted} />
      </Pressable>
      <OptionSheet
        visible={open}
        title={label}
        options={options}
        value={value}
        onClose={() => setOpen(false)}
        onSelect={(next) => { setOpen(false); onChange(next); }}
      />
    </View>
  );
}

export function OptionSheet<T extends string>({ visible, title, options, value, onSelect, onClose }: {
  visible: boolean; title: string; options: readonly Option<T>[]; value?: T | ''; onSelect: (value: T) => void; onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title={title}>
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected, selected }}
            accessibilityLabel={option.label}
            onPress={() => onSelect(option.value)}
            style={({ pressed }) => [styles.option, pressed && { backgroundColor: colors.lavender }]}
          >
            <Text variant={selected ? 'bodyStrong' : 'body'} style={{ flex: 1 }}>{option.label}</Text>
            {selected ? <Icon name="checkmark" color={colors.primary} /> : null}
          </Pressable>
        );
      })}
    </BottomSheet>
  );
}

/** The website's schedule day strip: equal buttons in a #f2f6ff track, white when selected, a dot under today. */
export function DayStrip<T extends string | number>({ days, value, today, onChange, label }: {
  days: readonly { key: T; short: string; long: string }[]; value: T; today?: T; onChange: (key: T) => void; label: string;
}) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={styles.strip}>
      {days.map((day) => {
        const selected = day.key === value;
        return (
          <Pressable
            key={String(day.key)}
            accessibilityRole="radio"
            accessibilityLabel={`${day.long}${day.key === today ? ' (today)' : ''}`}
            accessibilityState={{ checked: selected, selected }}
            onPress={() => onChange(day.key)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={[styles.stripDay, selected && styles.stripDayOn]}
          >
            <Text variant="label" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75} maxFontSizeMultiplier={1.3} style={{ fontSize: 12.5, color: selected ? colors.segmentedActive : colors.segmentedInk }}>{day.short}</Text>
            {day.key === today ? <View style={styles.todayDot} /> : null}
          </Pressable>
        );
      })}
    </View>
  );
}

/** Label/value pair for summaries and stats. */
export function Stat({ label, value }: { label: string; value: string | number }) {
  return (
    <View style={styles.stat} accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="caption" tone="muted" numberOfLines={2}>{label}</Text>
      <Text variant="heading" style={{ color: colors.streak }}>{String(value)}</Text>
    </View>
  );
}

export function StatGrid({ children }: { children: ReactNode }) {
  return <View style={styles.statGrid}>{children}</View>;
}

export function SectionTitle({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View style={styles.sectionTitle}>
      <Text variant="heading" style={{ flex: 1, fontSize: 16.5 }}>{title}</Text>
      {action}
    </View>
  );
}

/** A switch-like row built on Pressable, so it keeps the theme on both platforms. */
export function ToggleRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (value: boolean) => void; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked: value, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => onChange(!value)}
      style={styles.toggleRow}
    >
      <View style={{ flex: 1, gap: spacing.xxs }}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? <Text variant="caption" tone="muted">{hint}</Text> : null}
      </View>
      <View style={[styles.switchTrack, value && { backgroundColor: colors.primary }]}>
        <View style={[styles.switchThumb, value && { alignSelf: 'flex-end' }]} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Website segmented control (schedule.css): #e9f0f9 track radius 12, 32px buttons radius 9, white active.
  segmented: { flexDirection: 'row', backgroundColor: colors.segmentedBg, borderRadius: radius.sm, padding: 3, gap: 2 },
  segment: { flex: 1, minHeight: 42, paddingVertical: 4, borderRadius: radius.xs, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 3 },
  segmentOn: { backgroundColor: colors.surface, shadowColor: '#5c789c', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 1 },
  // Website .day-chip: radius 14, #d6e2f5 border, .78rem bold.
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 36, paddingHorizontal: 10, paddingVertical: 4,
    borderRadius: 14, borderWidth: 1, borderColor: '#d6e2f5', backgroundColor: colors.surface,
  },
  chipRow: { gap: 6, paddingVertical: 6 },
  strip: { flexDirection: 'row', gap: 4, backgroundColor: colors.stripBg, borderRadius: 16, padding: 5 },
  stripDay: { flex: 1, minHeight: 38, paddingVertical: 6, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 2 },
  stripDayOn: { backgroundColor: colors.surface, shadowColor: '#5c789c', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 6, elevation: 1 },
  todayDot: { position: 'absolute', bottom: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: '#6b97e0' },
  track: { height: 6, borderRadius: radius.pill, backgroundColor: colors.progressTrack, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: radius.pill },
  select: {
    flexDirection: 'row', alignItems: 'center', minHeight: sizes.control, paddingHorizontal: 15,
    borderRadius: radius.input, borderWidth: 1, borderColor: colors.inputBorder, backgroundColor: colors.inputBg,
  },
  option: { flexDirection: 'row', alignItems: 'center', minHeight: sizes.touch, paddingHorizontal: spacing.sm, borderRadius: radius.sm },
  stat: { flexGrow: 1, flexBasis: '45%', backgroundColor: colors.surfaceMuted, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, paddingHorizontal: 12, paddingVertical: 10, gap: spacing.xxs },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  sectionTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizes.touch },
  switchTrack: { width: 46, height: 26, borderRadius: radius.pill, backgroundColor: colors.lineStrong, padding: 3, justifyContent: 'center' },
  switchThumb: { width: 20, height: 20, borderRadius: radius.pill, backgroundColor: colors.surface },
});
