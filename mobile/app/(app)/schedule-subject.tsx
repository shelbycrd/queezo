import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useUnsavedChanges } from '../../src/hooks/useUnsavedChanges';
import { Pressable, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import {
  Button, Card, Chip, ConfirmDialog, ErrorState, IconButton, Notice, ScreenContainer, SectionTitle, SegmentedControl,
  SkeletonList, Text, TextInput, TimeField, useToast,
} from '../../src/components';
import { useSchedule, useScheduleWrites } from '../../src/features/schedule/api';
import {
  CODE_LIMIT, COLORS, MAX_MEETINGS_PER_SUBJECT, MAX_SUBJECTS, NAME_LIMIT, ROOM_LIMIT, SCHEDULE_DAYS, WEEKDAYS, conflictsForDraft,
  convertDraft, describeConflict, describeScheduleError, draftFromMinutes, expandRows, groupMeetings, toApiTime, validateRow,
  type DraftRow, type ScheduleColor, type TimeFormat,
} from '../../src/features/schedule/logic';
import { colors, radius, spacing, subjectTones } from '../../src/theme';

const DEFAULT_TIMES = { start: 480, end: 570 };
let counter = 0;

export default function ScheduleSubject() {
  const params = useLocalSearchParams<{ id?: string; day?: string }>();
  const editingId = params.id ? Number(params.id) : null;
  const router = useRouter();
  const toast = useToast();
  const schedule = useSchedule();
  const { save, remove, setFormat } = useScheduleWrites();
  const format: TimeFormat = schedule.data?.time_format ?? '12h';
  const subject = editingId ? schedule.data?.subjects.find((item) => item.id === editingId) ?? null : null;

  const [form, setForm] = useState({ name: '', code: '', instructor: '', location: '', color: 'blue' as ScheduleColor });
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [ready, setReady] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const formatRef = useRef(format);
  const initial = useRef<string | null>(null);
  useEffect(() => { if (ready && initial.current === null) initial.current = JSON.stringify({ form, rows }); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps
  const allowLeave = useUnsavedChanges(ready && initial.current !== null && JSON.stringify({ form, rows }) !== initial.current && !save.isPending);

  const makeRow = (row: { days: number[]; ids: Record<number, number>; start: number; end: number; location: string }, fmt: TimeFormat): DraftRow => ({
    key: ++counter, days: row.days, ids: row.ids, location: row.location,
    start: draftFromMinutes(row.start, fmt), end: draftFromMinutes(row.end, fmt),
  });

  useEffect(() => {
    if (ready || !schedule.data || (editingId && !subject)) return;
    setForm({
      name: subject?.name ?? '', code: subject?.code ?? '', instructor: subject?.instructor ?? '',
      location: subject?.location ?? '', color: subject?.color ?? 'blue',
    });
    const day = params.day !== undefined ? Number(params.day) : null;
    setRows(subject ? groupMeetings(subject.meetings).map((row) => makeRow(row, format))
      : [makeRow({ days: day === null || Number.isNaN(day) ? [] : [day], ids: {}, ...DEFAULT_TIMES, location: '' }, format)]);
    formatRef.current = format;
    setReady(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schedule.data, subject, editingId, ready]);

  // Switching 12H/24H re-expresses every valid entry without changing its value.
  useEffect(() => {
    if (!ready || formatRef.current === format) return;
    const from = formatRef.current;
    setRows((current) => current.map((row) => ({ ...row, start: convertDraft(row.start, from, format), end: convertDraft(row.end, from, format) })));
    formatRef.current = format;
  }, [format, ready]);

  const checks = useMemo(() => rows.map((row) => validateRow(row, format)), [rows, format]);
  const meetingCount = rows.reduce((total, row) => total + row.days.length, 0);
  const tooMany = meetingCount > MAX_MEETINGS_PER_SUBJECT;
  const nameError = attempted && !form.name.trim() ? 'Enter a subject name.' : null;
  const atSubjectLimit = !editingId && (schedule.data?.subjects.length ?? 0) >= MAX_SUBJECTS;

  // Overlaps with the rest of the schedule are a warning only; the class can still be saved.
  const conflicts = useMemo(() => {
    const meetings = rows.flatMap((row, index) => {
      const { start, end, valid } = checks[index] ?? {};
      if (!valid || start === null || end === null || start === undefined || end === undefined) return [];
      return row.days.map((weekday) => ({
        id: row.ids[weekday] ?? -(row.key * 10 + weekday + 1), weekday, start: toApiTime(start), end: toApiTime(end), location: row.location,
      }));
    });
    const draft = { id: editingId ?? 0, name: form.name.trim() || 'This class', code: null, instructor: null, location: form.location, color: form.color, meetings };
    return conflictsForDraft(draft, schedule.data?.subjects ?? []).map((item) => describeConflict(item, format));
  }, [rows, checks, editingId, form, schedule.data, format]);

  const updateRow = (key: number, change: Partial<DraftRow>) => setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const toggleDay = (row: DraftRow, day: number) => updateRow(row.key, {
    days: row.days.includes(day) ? row.days.filter((item) => item !== day) : [...row.days, day].sort((a, b) => a - b),
  });

  async function submit() {
    setAttempted(true);
    setServerError(null);
    if (save.isPending) return;
    if (!form.name.trim() || checks.some((check) => !check.valid) || tooMany) {
      setServerError('Check the highlighted fields.');
      return;
    }
    try {
      const response = await save.mutateAsync({
        id: editingId,
        body: {
          name: form.name.trim(), code: form.code.trim() || null, instructor: form.instructor.trim() || null,
          location: form.location.trim() || null, color: form.color,
          meetings: expandRows(rows.map((row, index) => ({ ...row, start: checks[index].start!, end: checks[index].end! }))),
        },
      });
      const warnings = response.warnings ?? [];
      toast.show(warnings.length
        ? `Saved. ${warnings.length} overlapping time${warnings.length === 1 ? '' : 's'} found; review your schedule.`
        : editingId ? 'Class updated.' : 'Class added.', warnings.length ? 'info' : 'success');
      allowLeave();
      router.back();
    } catch (error) {
      setServerError(describeScheduleError(describeError(error)));
    }
  }

  async function deleteSubject() {
    if (!editingId) return;
    try {
      await remove.mutateAsync(editingId);
      toast.show('Class deleted.', 'success');
      setConfirmDelete(false);
      allowLeave();
      router.back();
    } catch (error) {
      setConfirmDelete(false);
      toast.show(describeError(error), 'error');
    }
  }

  if (schedule.isPending || (!ready && !(editingId && schedule.data && !subject))) {
    return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={3} label="Loading class" /></ScreenContainer>;
  }
  if (schedule.isError && !schedule.data) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(schedule.error)} onRetry={() => void schedule.refetch()} /></ScreenContainer>;
  }
  if (editingId && !subject) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState title="Class not found" message="This class was deleted or is no longer in your schedule." /></ScreenContainer>;
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: editingId ? 'Edit class' : 'Add class' }} />
      {atSubjectLimit ? <Notice message={`You can keep up to ${MAX_SUBJECTS} subjects. Delete one to add another.`} /> : null}
      <Card>
        <TextInput label="Subject name" value={form.name} maxLength={NAME_LIMIT} onChangeText={(name) => setForm({ ...form, name })} error={nameError ?? undefined} placeholder="e.g. Calculus" />
        <View style={styles.pair}>
          <View style={{ flex: 1 }}><TextInput label="Code (optional)" value={form.code} maxLength={CODE_LIMIT} autoCapitalize="characters" onChangeText={(code) => setForm({ ...form, code })} /></View>
          <View style={{ flex: 1 }}><TextInput label="Room (optional)" value={form.location} maxLength={ROOM_LIMIT} onChangeText={(location) => setForm({ ...form, location })} /></View>
        </View>
        <TextInput label="Instructor (optional)" value={form.instructor} maxLength={NAME_LIMIT} onChangeText={(instructor) => setForm({ ...form, instructor })} />
        <Text variant="label" tone="muted">Color</Text>
        <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Subject color">
          {COLORS.map((item) => {
            const selected = form.color === item.key;
            return (
              <Pressable key={item.key} accessibilityRole="radio" accessibilityLabel={item.label} accessibilityState={{ selected }}
                onPress={() => setForm({ ...form, color: item.key })} hitSlop={4}
                style={[styles.swatch, { backgroundColor: subjectTones[item.key].bg, borderColor: subjectTones[item.key].tone }, selected && styles.swatchOn]} />
            );
          })}
        </View>
      </Card>

      <SectionTitle title="Meeting times" action={
        <View style={{ width: 120 }}>
          <SegmentedControl label="Time format" value={format} disabled={setFormat.isPending}
            onChange={(next) => setFormat.mutate(next, { onError: (error) => toast.show(describeError(error), 'error') })}
            options={[{ value: '12h', label: '12H' }, { value: '24h', label: '24H' }]} />
        </View>
      } />
      {rows.map((row, index) => {
        const check = checks[index];
        const errors = attempted ? check.errors : {};
        const showSunday = row.days.includes(6);
        return (
          <Card key={row.key}>
            <View style={styles.pair}>
              <Text variant="bodyStrong" style={{ flex: 1 }}>Time slot {index + 1}</Text>
              <IconButton icon="trash-outline" tone="danger" label={`Remove time slot ${index + 1}`} disabled={rows.length === 1}
                onPress={() => setRows(rows.filter((item) => item.key !== row.key))} />
            </View>
            <View style={styles.days} accessibilityLabel="Days">
              {[...SCHEDULE_DAYS, ...(showSunday ? [WEEKDAYS[6]] : [])].map((day) => (
                <Chip key={day.key} label={day.short} accessibilityLabel={day.long} selected={row.days.includes(day.key)} onPress={() => toggleDay(row, day.key)} />
              ))}
            </View>
            {errors.days ? <Text variant="caption" tone="danger">{errors.days}</Text> : null}
            <TimeField label="Start time" format={format} text={row.start.text} period={row.start.period} error={errors.start}
              onChange={(start) => updateRow(row.key, { start })} />
            <TimeField label="End time" format={format} text={row.end.text} period={row.end.period} error={errors.end}
              onChange={(end) => updateRow(row.key, { end })} />
            <TextInput label="Room for this time (optional)" value={row.location} maxLength={ROOM_LIMIT} error={errors.location}
              onChangeText={(location) => updateRow(row.key, { location })} hint="Leave empty to use the subject's room." />
          </Card>
        );
      })}
      <Button label="Add another time" icon="add" variant="secondary" disabled={rows.length >= MAX_MEETINGS_PER_SUBJECT}
        onPress={() => setRows([...rows, makeRow({ days: [], ids: {}, ...DEFAULT_TIMES, location: '' }, format)])} />
      {tooMany ? <Notice message={`A class can have up to ${MAX_MEETINGS_PER_SUBJECT} meeting times. You selected ${meetingCount}.`} /> : null}

      {conflicts.length ? (
        <Card style={{ borderColor: colors.errorLine }}>
          <Text variant="bodyStrong">Overlaps with your schedule</Text>
          {conflicts.map((text, index) => <Text key={index} variant="caption" tone="muted">• {text}</Text>)}
          <Text variant="caption" tone="muted">You can still save. Overlapping classes are highlighted on your timetable.</Text>
        </Card>
      ) : null}

      <Notice message={serverError} />
      <Button label={editingId ? 'Save changes' : 'Add class'} icon="checkmark" loading={save.isPending} disabled={atSubjectLimit} onPress={() => void submit()} />
      {editingId ? <Button label="Delete class" icon="trash-outline" variant="destructive" onPress={() => setConfirmDelete(true)} /> : null}
      <ConfirmDialog visible={confirmDelete} destructive loading={remove.isPending} title="Delete class?"
        message={`“${subject?.name ?? ''}” and all of its meeting times will be removed from your schedule. This can’t be undone.`}
        confirmLabel="Delete class" onConfirm={() => void deleteSubject()} onCancel={() => setConfirmDelete(false)} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  days: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  swatch: { width: 40, height: 40, borderRadius: radius.pill, borderWidth: 3 },
  swatchOn: { transform: [{ scale: 1.15 }], borderColor: colors.ink },
});
