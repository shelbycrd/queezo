import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import {
  Button, Card, EmptyState, ErrorState, MonthCalendar, Notice, ScreenContainer, SectionTitle,
  SegmentedControl, SelectField, SkeletonList, Stat, StatGrid, Text, useToast,
} from '../../src/components';
import { useDeadlineCalendar, useDeadlineList, useDeadlineSummary, useDeadlineWrites, useReminders } from '../../src/features/deadlines/api';
import { DeadlineRow } from '../../src/features/deadlines/DeadlineRow';
import {
  PRIORITIES, STATUSES, TYPES, dateLabel, groupDeadlines, localDateKey, monthDays, type Deadline, type DeadlineStatus,
} from '../../src/features/deadlines/logic';
import { rememberView, savedView } from '../../src/features/deadlines/viewMode';
import { setForegroundRoute } from '../../src/features/notifications/native';
import { useSchedule } from '../../src/features/schedule/api';
import { useNow } from '../../src/hooks/useNow';
import { colors, spacing } from '../../src/theme';

const PAGE_SIZE = 25;
const ALL = '';
const TYPE_OPTIONS = [{ value: ALL, label: 'All types' }, ...Object.entries(TYPES).map(([value, label]) => ({ value, label }))];
const PRIORITY_OPTIONS = [{ value: ALL, label: 'All priorities' }, ...Object.entries(PRIORITIES).map(([value, label]) => ({ value, label }))];
const STATUS_OPTIONS = [{ value: 'active', label: 'Unfinished' }, { value: 'pending', label: STATUSES.pending }, { value: 'in_progress', label: STATUSES.in_progress }];
const HISTORY_SORTS = [{ value: 'completed_desc', label: 'Completed most recently' }, { value: 'completed_asc', label: 'Completed oldest first' }, { value: 'due', label: 'Original due date' }];

export default function Deadlines() {
  const router = useRouter();
  const toast = useToast();
  const now = useNow();
  const { userId } = useApi();
  const today = localDateKey(now);
  // While this screen is open, a deadline notification is not also shown as a banner.
  useFocusEffect(useCallback(() => { setForegroundRoute('/deadlines'); return () => setForegroundRoute(''); }, []));
  const schedule = useSchedule();
  const format = schedule.data?.time_format ?? '12h';

  const [mode, setMode] = useState<'list' | 'calendar'>('list');
  const [history, setHistory] = useState(false);
  const [historySort, setHistorySort] = useState('completed_desc');
  const [filters, setFilters] = useState({ subject_id: ALL, type: ALL, status: 'active', priority: ALL });
  const [page, setPage] = useState(0);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selectedDay, setSelectedDay] = useState(today);
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => { void savedView(userId).then(setMode); }, [userId]);
  useEffect(() => { setPage(0); }, [filters, history, historySort, mode, selectedDay]);

  const calendar = !history && mode === 'calendar';
  const filterValues = { ...filters, status: history ? 'completed' : filters.status };
  const listQuery = {
    ...filterValues, limit: PAGE_SIZE, offset: page * PAGE_SIZE, sort: history ? historySort : 'due',
    ...(calendar ? { due_from: selectedDay, due_to: selectedDay } : {}),
  };
  const list = useDeadlineList(listQuery);
  const range = monthDays(month);
  const monthSummary = useDeadlineCalendar(filterValues, range.from, range.to, calendar);
  const totals = useDeadlineSummary();
  const reminders = useReminders();
  const { save } = useDeadlineWrites();

  // A page that empties (after a completion or delete) steps back to the previous one.
  useEffect(() => { if (list.data && !list.data.items.length && page) setPage(page - 1); }, [list.data, page]);

  const marks = useMemo(() => new Map((monthSummary.data?.days ?? []).map((day) => [day.date, { count: day.count, color: day.color }])), [monthSummary.data]);
  const groups = useMemo(() => groupDeadlines(list.data?.items ?? [], now), [list.data, now]);
  const filtered = Boolean(filters.subject_id || filters.type || filters.priority || (!history && filters.status !== 'active'));
  const subjectOptions = [{ value: ALL, label: 'All subjects' }, ...(schedule.data?.subjects ?? []).map((subject) => ({ value: String(subject.id), label: subject.name }))];

  function changeMode(next: 'list' | 'calendar') { setMode(next); void rememberView(userId, next); }
  const openEditor = (id?: number, day?: string) => router.push({ pathname: '/deadline-editor', params: { ...(id ? { id: String(id) } : {}), ...(day ? { day } : {}) } });

  async function setStatus(item: Deadline, status: DeadlineStatus) {
    if (save.isPending || item.status === status) return;
    try {
      await save.mutateAsync({ id: item.id, body: { status } });
      toast.show(status === 'completed' ? 'Deadline completed.' : item.status === 'completed' ? 'Deadline reopened.' : 'Status updated.', 'success');
    } catch (error) { toast.show(describeError(error), 'error'); }
  }
  const rows = (items: Deadline[]) => items.map((item) => (
    <DeadlineRow key={item.id} item={item} format={format} now={now} busy={save.isPending}
      onPress={() => openEditor(item.id)}
      onToggleComplete={() => void setStatus(item, item.status === 'completed' ? 'pending' : 'completed')} />
  ));

  const refresh = () => { void list.refetch(); void totals.refetch(); void monthSummary.refetch(); void reminders.refetch(); };

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']} refreshControl={<RefreshControl refreshing={list.isRefetching} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}>
      <Button label="Add deadline" icon="add" onPress={() => openEditor(undefined, calendar ? selectedDay : undefined)} />

      {totals.data ? (
        <StatGrid>
          <Stat label="Overdue" value={totals.data.overdue} />
          <Stat label="Due Soon" value={totals.data.due_soon} />
          <Stat label="In Progress" value={totals.data.in_progress} />
        </StatGrid>
      ) : totals.isError ? <Notice tone="info" message="Totals are unavailable right now." /> : null}

      {reminders.data?.notifications.length ? (
        <Notice tone="info" message={`${reminders.data.unread_count} reminder${reminders.data.unread_count === 1 ? '' : 's'} waiting. See Home to dismiss them.`} />
      ) : null}

      <SegmentedControl label="Deadline section" value={history ? 'history' : 'active'} onChange={(value) => setHistory(value === 'history')}
        options={[{ value: 'active', label: 'Active' }, { value: 'history', label: 'Completed History' }]} />
      {!history ? (
        <SegmentedControl label="Deadline view" value={mode} onChange={changeMode} options={[{ value: 'list', label: 'List' }, { value: 'calendar', label: 'Calendar' }]} />
      ) : null}

      <View style={styles.row}>
        <Button label={showFilters ? 'Hide filters' : filtered ? 'Filters (on)' : 'Filters'} icon="filter-outline" variant="outline" fullWidth={false} style={{ flex: 1 }} onPress={() => setShowFilters(!showFilters)} />
        <Button label="Reminders" icon="notifications-outline" variant="outline" fullWidth={false} style={{ flex: 1 }} onPress={() => router.push('/deadline-preferences')} />
      </View>
      {showFilters ? (
        <Card>
          <SelectField label="Subject" value={filters.subject_id} options={subjectOptions} onChange={(subject_id) => setFilters({ ...filters, subject_id })} />
          <SelectField label="Type" value={filters.type} options={TYPE_OPTIONS} onChange={(type) => setFilters({ ...filters, type })} />
          <SelectField label="Priority" value={filters.priority} options={PRIORITY_OPTIONS} onChange={(priority) => setFilters({ ...filters, priority })} />
          {!history ? <SelectField label="Status" value={filters.status} options={STATUS_OPTIONS} onChange={(status) => setFilters({ ...filters, status })} /> : (
            <SelectField label="Sort" value={historySort} options={HISTORY_SORTS} onChange={setHistorySort} />
          )}
          {filtered ? <Button label="Clear filters" variant="secondary" onPress={() => setFilters({ subject_id: ALL, type: ALL, status: 'active', priority: ALL })} /> : null}
        </Card>
      ) : null}

      {calendar ? (
        <Card>
          <MonthCalendar month={month} today={today} selected={selectedDay} marks={marks}
            onMonthChange={(next) => { setMonth(next); setSelectedDay(today.startsWith(next) ? today : `${next}-01`); }}
            onSelect={setSelectedDay} />
          {monthSummary.isError ? <Notice message={describeError(monthSummary.error)} /> : null}
          <Button label="Today" variant="secondary" onPress={() => { setMonth(today.slice(0, 7)); setSelectedDay(today); }} />
        </Card>
      ) : null}

      {calendar ? <SectionTitle title={dateLabel(selectedDay)} action={<Button label="Add" icon="add" variant="secondary" fullWidth={false} onPress={() => openEditor(undefined, selectedDay)} />} /> : null}

      {list.isPending ? <SkeletonList rows={3} label="Loading deadlines" /> : list.isError && !list.data ? (
        <ErrorState message={describeError(list.error)} onRetry={() => void list.refetch()} />
      ) : !list.data?.items.length ? (
        <EmptyState icon="flag-outline"
          title={history ? 'No completed deadlines yet.' : calendar ? 'Nothing due this day.' : filtered ? 'No deadlines match these filters.' : 'No upcoming deadlines.'}
          message={history ? 'Completed deadlines appear here.' : 'Add assignments, quizzes, exams and projects to keep track of them.'} />
      ) : history || calendar ? (
        <View style={{ gap: spacing.sm }}>{rows(list.data.items)}</View>
      ) : (
        groups.map((group) => (
          <View key={group.label} style={{ gap: spacing.sm }}>
            <Text variant="bodyStrong" style={group.label === 'Overdue' ? { color: colors.errorText } : null}>{group.label}</Text>
            {rows(group.items)}
          </View>
        ))
      )}

      {list.data && (page > 0 || list.data.has_more) ? (
        <View style={styles.pager}>
          <Button label="Previous" variant="outline" fullWidth={false} disabled={page === 0} onPress={() => setPage(page - 1)} />
          <Text tone="muted">Page {page + 1}</Text>
          <Button label="Next" variant="outline" fullWidth={false} disabled={!list.data.has_more} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}

      {list.data?.items.length ? (
        <Text variant="caption" tone="muted">Tap the circle to complete or reopen. Tap a deadline to edit, change status or delete it.</Text>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});
