import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useUnsavedChanges } from '../../src/hooks/useUnsavedChanges';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import {
  BottomSheet, Button, Card, ConfirmDialog, ErrorState, MonthCalendar, Notice, ScreenContainer, SegmentedControl, SelectField,
  SkeletonList, Text, TextInput, TimeField, useToast,
} from '../../src/components';
import { useDeadline, useDeadlineWrites, useReminderPreferences } from '../../src/features/deadlines/api';
import {
  DESCRIPTION_LIMIT, MAX_OFFSET, PRIORITIES, STATUSES, TITLE_LIMIT, TYPES, dateLabel, deviceZone, isDateKey, localDateKey,
  offsetLabel, parseOffsets, type DeadlineStatus, type DeadlineType, type Priority, type ReminderMode,
} from '../../src/features/deadlines/logic';
import { useSchedule, useScheduleWrites } from '../../src/features/schedule/api';
import { convertDraft, draftFromMinutes, formatTime, fromApiTime, parseDraft, toApiTime, type TimeDraft, type TimeFormat } from '../../src/features/schedule/logic';
import { spacing } from '../../src/theme';

const DEFAULT_TIME = 23 * 60 + 59;
const option = <T extends string>(labels: Record<T, string>) => (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
const REMINDER_MODES = [
  { value: 'default' as const, label: 'Use my default reminders' }, { value: 'custom' as const, label: 'Custom for this deadline' },
  { value: 'disabled' as const, label: 'No reminders' },
];
const NO_SUBJECT = 'none';

interface Form {
  title: string; type: DeadlineType; subject: string; description: string; due_date: string; time: TimeDraft;
  timezone: string; priority: Priority; status: DeadlineStatus; reminder_mode: ReminderMode; offsets: string;
}

export default function DeadlineEditor() {
  const params = useLocalSearchParams<{ id?: string; day?: string }>();
  const id = params.id ? Number(params.id) : null;
  const router = useRouter();
  const toast = useToast();
  const deadline = useDeadline(id);
  const schedule = useSchedule();
  const preferences = useReminderPreferences();
  const { save, remove } = useDeadlineWrites();
  const { setFormat } = useScheduleWrites();
  const format: TimeFormat = schedule.data?.time_format ?? '12h';
  const [form, setForm] = useState<Form | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [pickMonth, setPickMonth] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const formatRef = useRef(format);
  const initial = useRef<string | null>(null);
  useEffect(() => { if (form && initial.current === null) initial.current = JSON.stringify(form); }, [form]);
  const allowLeave = useUnsavedChanges(Boolean(form && initial.current !== null && JSON.stringify(form) !== initial.current) && !save.isPending);

  // Fill once the deadline (when editing) and the default time zone are known.
  useEffect(() => {
    if (form || (id && !deadline.data) || (!id && preferences.isPending)) return;
    const item = deadline.data;
    const base = draftFromMinutes(item ? fromApiTime(item.due_time) ?? DEFAULT_TIME : DEFAULT_TIME, format);
    const day = params.day && isDateKey(params.day) ? params.day : null;
    setForm({
      title: item?.title ?? '', type: item?.type ?? 'assignment', subject: item?.subject_id ? String(item.subject_id) : NO_SUBJECT,
      description: item?.description ?? '', due_date: item?.due_date ?? day ?? localDateKey(new Date()),
      time: item ? base : { ...base, text: '' }, timezone: item?.timezone ?? preferences.data?.timezone ?? deviceZone(),
      priority: item?.priority ?? 'medium', status: item?.status ?? 'pending', reminder_mode: item?.reminder_mode ?? 'default',
      offsets: item?.reminder_offsets.join(', ') ?? '',
    });
    formatRef.current = format;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deadline.data, preferences.isPending, form, id]);

  useEffect(() => {
    if (!form || formatRef.current === format) return;
    const from = formatRef.current;
    setForm({ ...form, time: convertDraft(form.time, from, format) });
    formatRef.current = format;
  }, [format, form]);

  const item = deadline.data;
  const lockedDue = item?.status === 'completed' && form?.status === 'completed';
  const subjects = schedule.data?.subjects ?? [];
  const subjectOptions = [{ value: NO_SUBJECT, label: 'No subject' }, ...subjects.map((subject) => ({ value: String(subject.id), label: subject.name }))];
  if (item?.subject_id && !subjects.some((subject) => subject.id === item.subject_id) && item.subject) {
    subjectOptions.push({ value: String(item.subject_id), label: `${item.subject.name} (removed)` });
  }

  async function submit() {
    if (!form || save.isPending) return;
    setError(null);
    if (!form.title.trim()) { setError('Enter a title.'); return; }
    if (!isDateKey(form.due_date)) { setError('Enter a date in YYYY-MM-DD format from 1900 to 9998.'); return; }
    const parsed = form.time.text.trim() ? parseDraft(form.time, format) : null;
    if (parsed?.error !== undefined) { setError(parsed.error); return; }
    const custom = form.reminder_mode === 'custom' ? parseOffsets(form.offsets) : [];
    if (form.reminder_mode === 'custom' && !custom?.length) { setError(`Enter 1 to 5 reminder offsets from 0 to ${MAX_OFFSET} minutes.`); return; }
    const body: Record<string, unknown> = {
      title: form.title.trim(), type: form.type, subject_id: form.subject === NO_SUBJECT ? null : Number(form.subject),
      description: form.description.trim() || null, priority: form.priority, status: form.status,
      reminder_mode: form.reminder_mode, reminder_offsets: custom ?? [],
    };
    // A completed deadline keeps its original due date until it is reopened (server rule).
    if (!lockedDue) Object.assign(body, { due_date: form.due_date, due_time: parsed ? toApiTime(parsed.minutes!) : null, timezone: form.timezone });
    try {
      await save.mutateAsync({ id, body });
      toast.show(id ? 'Deadline updated.' : 'Deadline added.', 'success');
      allowLeave();
      router.back();
    } catch (failure) {
      setError(describeError(failure));
    }
  }

  async function deleteDeadline() {
    if (!id) return;
    try {
      await remove.mutateAsync(id);
      toast.show('Deadline deleted.', 'success');
      setConfirmDelete(false);
      allowLeave();
      router.back();
    } catch (failure) {
      setConfirmDelete(false);
      toast.show(describeError(failure), 'error');
    }
  }

  if (id && deadline.isError) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(deadline.error)} onRetry={() => void deadline.refetch()} /></ScreenContainer>;
  }
  if (!form) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={3} label="Loading deadline" /></ScreenContainer>;

  const set = (change: Partial<Form>) => setForm({ ...form, ...change });
  const parsedOffsets = form.reminder_mode === 'custom' ? parseOffsets(form.offsets) : null;

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: id ? 'Edit deadline' : 'Add deadline' }} />
      <Card>
        <TextInput label="Title" value={form.title} maxLength={TITLE_LIMIT} onChangeText={(title) => set({ title })} placeholder="e.g. Lab report" />
        <SelectField label="Type" value={form.type} options={option(TYPES)} onChange={(type) => set({ type })} />
        <SelectField label="Subject" value={form.subject} options={subjectOptions} onChange={(subject) => set({ subject })} />
        {!subjects.length ? <Text variant="caption" tone="muted">Add classes in Class Schedule to link deadlines to subjects.</Text> : null}
        <TextInput label="Notes (optional)" value={form.description} maxLength={DESCRIPTION_LIMIT} multiline onChangeText={(description) => set({ description })} />
      </Card>

      <Card>
        <Text variant="bodyStrong">Due</Text>
        {lockedDue ? <Notice tone="info" message="Reopen the deadline before changing its original due date or time." /> : null}
        <View style={styles.pair}>
          <View style={{ flex: 1 }}>
            <TextInput label="Date (YYYY-MM-DD)" value={form.due_date} editable={!lockedDue} maxLength={10} keyboardType="numbers-and-punctuation"
              onChangeText={(due_date) => set({ due_date })} hint={isDateKey(form.due_date) ? dateLabel(form.due_date) : undefined} />
          </View>
          <Button label="Pick" icon="calendar-outline" variant="secondary" fullWidth={false} disabled={lockedDue}
            onPress={() => { setPickMonth((isDateKey(form.due_date) ? form.due_date : localDateKey(new Date())).slice(0, 7)); setPicking(true); }} />
        </View>
        <View style={styles.pair}>
          <TimeField label="Time (optional)" format={format} text={form.time.text} period={form.time.period} onChange={(time) => !lockedDue && set({ time })}
            placeholder={formatTime(DEFAULT_TIME, format).replace(/ (AM|PM)$/, '')} />
        </View>
        <Text variant="caption" tone="muted">Leave the time empty for {formatTime(DEFAULT_TIME, format)}.</Text>
        <SegmentedControl label="Time format" value={format} onChange={(next) => setFormat.mutate(next, { onError: (failure) => setError(describeError(failure)) })}
          options={[{ value: '12h', label: '12H' }, { value: '24h', label: '24H' }]} />
        <TextInput label="Time zone" value={form.timezone} editable={!lockedDue} autoCapitalize="none" autoCorrect={false} maxLength={80}
          onChangeText={(timezone) => set({ timezone })} hint="An IANA name, such as Asia/Manila." />
      </Card>

      <Card>
        <SelectField label="Priority" value={form.priority} options={option(PRIORITIES)} onChange={(priority) => set({ priority })} />
        <SelectField label="Status" value={form.status} options={option(STATUSES)} onChange={(status) => set({ status })} />
        {item?.completed_at ? <Text variant="caption" tone="muted">Completed {new Date(item.completed_at).toLocaleString()}{item.completed_late ? ' (late)' : ''}.</Text> : null}
      </Card>

      <Card>
        <SelectField label="Reminders" value={form.reminder_mode} options={REMINDER_MODES} onChange={(reminder_mode) => set({ reminder_mode })} />
        {form.reminder_mode === 'default' && preferences.data ? (
          <Text variant="caption" tone="muted">
            {preferences.data.enabled ? `Defaults: ${preferences.data.offsets.map(offsetLabel).join(', ') || 'none'}.` : 'Default reminders are turned off in your preferences.'}
          </Text>
        ) : null}
        {form.reminder_mode === 'custom' ? (
          <>
            <TextInput label="Minutes before the deadline" value={form.offsets} keyboardType="numbers-and-punctuation" placeholder="1440, 180, 0"
              onChangeText={(offsets) => set({ offsets })} hint={`Up to five numbers from 0 to ${MAX_OFFSET}, separated by commas.`} />
            {parsedOffsets?.length ? <Text variant="caption" tone="muted">{parsedOffsets.map(offsetLabel).join(', ')}</Text> : null}
          </>
        ) : null}
        <Text variant="caption" tone="muted">Reminders appear in Queezo (Home and the website bell) and as phone notifications when allowed in Sounds & notifications.</Text>
      </Card>

      <Notice message={error} />
      <Button label={id ? 'Save changes' : 'Add deadline'} icon="checkmark" loading={save.isPending} onPress={() => void submit()} />
      {id ? <Button label="Delete deadline" icon="trash-outline" variant="destructive" onPress={() => setConfirmDelete(true)} /> : null}

      <BottomSheet visible={picking} onClose={() => setPicking(false)} title="Due date">
        <MonthCalendar month={pickMonth} onMonthChange={setPickMonth} today={localDateKey(new Date())}
          selected={isDateKey(form.due_date) ? form.due_date : null} onSelect={(day) => { set({ due_date: day }); setPicking(false); }} />
      </BottomSheet>
      <ConfirmDialog visible={confirmDelete} destructive loading={remove.isPending} title="Delete deadline?"
        message={`“${item?.title ?? ''}” will be permanently deleted.`} confirmLabel="Delete" onConfirm={() => void deleteDeadline()} onCancel={() => setConfirmDelete(false)} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
});
