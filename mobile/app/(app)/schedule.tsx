import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import {
  Badge, Button, Card, ConfirmDialog, ErrorState, ListItem, Notice, ScreenContainer, SectionTitle, SegmentedControl,
  SkeletonList, Text, useToast,
} from '../../src/components';
import { useSchedule, useScheduleWrites } from '../../src/features/schedule/api';
import { SCHEDULE_DAYS, dayEntries, describeConflict, scheduleStatus, weekdayIndex, type TimeFormat } from '../../src/features/schedule/logic';
import { ScheduleDayList } from '../../src/features/schedule/ScheduleDay';
import { useNow } from '../../src/hooks/useNow';
import { colors, spacing, toneFor } from '../../src/theme';

/** The website's weekly timetable, stacked by day for a phone. Tap a class to edit it. */
export default function Schedule() {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const schedule = useSchedule();
  const { setFormat, clear } = useScheduleWrites();
  const [confirmClear, setConfirmClear] = useState(false);

  const today = weekdayIndex(now);
  const subjects = schedule.data?.subjects ?? [];
  const format = schedule.data?.time_format ?? '12h';
  const overlapping = useMemo(() => new Set((schedule.data?.conflicts ?? []).flatMap((item) => [item.a.meeting_id, item.b.meeting_id])), [schedule.data]);
  // Keep Sunday-only subjects editable without giving Sunday a timetable column.
  const outside = subjects.filter((subject) => subject.meetings.every((meeting) => meeting.weekday === 6));
  const conflicts = schedule.data?.conflicts ?? [];

  const openEditor = (id?: number, day?: number) =>
    router.push({ pathname: '/schedule-subject', params: { ...(id ? { id: String(id) } : {}), ...(day !== undefined ? { day: String(day) } : {}) } });

  async function changeFormat(next: TimeFormat) {
    try { await setFormat.mutateAsync(next); } catch (error) { toast.show(describeError(error), 'error'); }
  }
  async function confirmClearSchedule() {
    try {
      await clear.mutateAsync();
      toast.show('Schedule cleared and saved to history.', 'success');
    } catch (error) { toast.show(describeError(error), 'error'); }
    setConfirmClear(false);
  }

  if (schedule.isPending) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={4} label="Loading your schedule" /></ScreenContainer>;
  if (schedule.isError && !schedule.data) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(schedule.error)} onRetry={() => void schedule.refetch()} /></ScreenContainer>;
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']} refreshControl={<RefreshControl refreshing={schedule.isRefetching} onRefresh={() => void schedule.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}>
      <SegmentedControl label="Time format" value={format} onChange={(next) => void changeFormat(next)} disabled={setFormat.isPending}
        options={[{ value: '12h', label: '12H' }, { value: '24h', label: '24H' }]} />
      <Button label="Add class" icon="add" onPress={() => openEditor(undefined, SCHEDULE_DAYS[today]?.key)} />

      {conflicts.length ? (
        <Card style={{ borderColor: colors.errorLine }}>
          <Text variant="bodyStrong" accessibilityLiveRegion="polite">{conflicts.length} overlapping meeting time{conflicts.length === 1 ? '' : 's'}</Text>
          {conflicts.slice(0, 4).map((item) => <Text key={`${item.a.meeting_id}-${item.b.meeting_id}`} variant="caption" tone="muted">• {describeConflict(item, format)}</Text>)}
          {conflicts.length > 4 ? <Text variant="caption" tone="muted">…and {conflicts.length - 4} more. Open a class to adjust its times.</Text> : null}
        </Card>
      ) : null}

      {!subjects.length ? (
        <Notice tone="info" message="Your schedule is empty. Add your classes to see them here and on Home." />
      ) : null}

      <SectionTitle title="Weekly timetable" />
      {SCHEDULE_DAYS.map((day) => {
        const entries = dayEntries(subjects, day.key);
        const live = scheduleStatus(entries, day.key, now);
        return (
          <Card key={day.key}>
            <View style={styles.dayHeader}>
              <Text variant="heading" style={{ flex: 1 }}>{day.long}</Text>
              {day.key === today ? <Badge label="Today" /> : null}
            </View>
            {entries.length ? (
              <ScheduleDayList entries={entries} format={format} states={live.byId} overlapping={overlapping} onPress={(entry) => openEditor(entry.subject.id)} />
            ) : <Text variant="caption" tone="muted">No classes.</Text>}
            <Button label="Add class" icon="add" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} accessibilityHint={`Adds a class on ${day.long}`} onPress={() => openEditor(undefined, day.key)} />
          </Card>
        );
      })}

      {outside.length ? (
        <Card padded={false}>
          <View style={{ padding: spacing.md }}><Text variant="bodyStrong">Other saved classes</Text></View>
          {outside.map((subject) => (
            <ListItem key={subject.id} leadingIcon="book-outline" title={subject.name}
              subtitle={[subject.code, subject.instructor, 'Sunday'].filter(Boolean).join(' · ')}
              trailing={<View style={[styles.swatch, { backgroundColor: toneFor(subject.color).tone }]} />}
              onPress={() => openEditor(subject.id)} />
          ))}
        </Card>
      ) : null}

      <SectionTitle title="Schedule tools" />
      <Button label="Schedule history" icon="time-outline" variant="outline" onPress={() => router.push('/schedule-history')} />
      <Button label="Clear schedule" icon="trash-outline" variant="destructive" disabled={!subjects.length} onPress={() => setConfirmClear(true)} />
      <ConfirmDialog visible={confirmClear} destructive loading={clear.isPending} title="Clear your schedule?"
        message="All classes are removed and saved to Schedule history, where you can restore them. The latest 10 cleared schedules are kept."
        confirmLabel="Clear schedule" onConfirm={() => void confirmClearSchedule()} onCancel={() => setConfirmClear(false)} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  dayHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  swatch: { width: 16, height: 16, borderRadius: 8 },
});
