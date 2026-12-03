import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { describeError } from '../../src/api/errors';
import {
  Button, Card, ConfirmDialog, EmptyState, ErrorState, ListItem, Notice, ScreenContainer, SkeletonList, Text, useToast,
} from '../../src/components';
import { useSchedule, useScheduleArchive, useScheduleHistory, useScheduleWrites } from '../../src/features/schedule/api';
import { WEEKDAYS, dayEntries } from '../../src/features/schedule/logic';
import { ScheduleDayList } from '../../src/features/schedule/ScheduleDay';
import { dateTimeLabel } from '../../src/features/deadlines/logic';
import { spacing } from '../../src/theme';

/** Cleared and replaced schedules (latest 10). Preview one, then restore it; the current one is archived. */
export default function ScheduleHistory() {
  const router = useRouter();
  const toast = useToast();
  const schedule = useSchedule();
  const history = useScheduleHistory();
  const { restore } = useScheduleWrites();
  const [selected, setSelected] = useState<{ id: number; archived_at: string } | null>(null);
  const [confirming, setConfirming] = useState(false);
  const archive = useScheduleArchive(selected?.id ?? null);
  const format = schedule.data?.time_format ?? '12h';

  async function confirmRestore() {
    if (!selected) return;
    try {
      await restore.mutateAsync(selected.id);
      toast.show('Schedule restored.', 'success');
      setConfirming(false);
      router.back();
    } catch (error) {
      setConfirming(false);
      toast.show(describeError(error), 'error');
    }
  }

  if (selected) {
    const days = WEEKDAYS.map((day) => ({ ...day, entries: dayEntries(archive.data?.subjects ?? [], day.key) })).filter((day) => day.entries.length);
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        <Button label="Back to history" icon="chevron-back" variant="outline" onPress={() => setSelected(null)} />
        <Text variant="heading">Saved {dateTimeLabel(selected.archived_at, format)}</Text>
        {archive.isPending ? <SkeletonList rows={3} label="Loading saved schedule" /> : archive.isError ? (
          <ErrorState message={describeError(archive.error)} onRetry={() => void archive.refetch()} />
        ) : (
          <>
            {days.map((day) => (
              <Card key={day.key}>
                <Text variant="bodyStrong">{day.long}</Text>
                <ScheduleDayList entries={day.entries} format={format} states={{}} />
              </Card>
            ))}
            <Notice tone="info" message="Restoring replaces your current classes. Your current schedule is saved to history first." />
            <Button label="Restore this schedule" icon="refresh" onPress={() => setConfirming(true)} />
          </>
        )}
        <ConfirmDialog visible={confirming} title="Restore this schedule?" loading={restore.isPending}
          message="Your current classes will be replaced and saved to history." confirmLabel="Restore"
          onConfirm={() => void confirmRestore()} onCancel={() => setConfirming(false)} />
      </ScreenContainer>
    );
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Text tone="muted">Clearing or restoring a schedule saves the previous one here. The latest {history.data?.limit ?? 10} are kept.</Text>
      {history.isPending ? <SkeletonList rows={3} label="Loading history" /> : history.isError ? (
        <ErrorState message={describeError(history.error)} onRetry={() => void history.refetch()} />
      ) : history.data.entries.length ? (
        <Card padded={false}>
          {history.data.entries.map((entry) => (
            <ListItem key={entry.id} leadingIcon="time-outline" title={dateTimeLabel(entry.archived_at, format)}
              subtitle={`${entry.subject_count} class${entry.subject_count === 1 ? '' : 'es'}`} onPress={() => setSelected(entry)} />
          ))}
        </Card>
      ) : (
        <View style={{ gap: spacing.md }}>
          <EmptyState icon="time-outline" title="No saved schedules yet" message="When you clear your schedule, it is saved here so you can restore it." />
        </View>
      )}
    </ScreenContainer>
  );
}
