import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { keys, useApi } from '../../../src/api/hooks';
import { useUser } from '../../../src/auth/AuthProvider';
import {
  Avatar, Button, Card, DayStrip, ErrorState, Icon, IconButton, Logo, Notice, ProgressBar, QueezoIcon, ScreenContainer,
  SectionTitle, Skeleton, SkeletonList, Text, type QueezoIconName,
} from '../../../src/components';
import { useDeadlineList, useDeadlineSummary, useDeadlineWrites, useReminders } from '../../../src/features/deadlines/api';
import { DeadlineRow } from '../../../src/features/deadlines/DeadlineRow';
import { dateTimeLabel } from '../../../src/features/deadlines/logic';
import { greeting, streakMessage, studyWeek, type Activity, type DashboardStats } from '../../../src/features/home/logic';
import { PHASE_NAMES } from '../../../src/features/pomodoro/core';
import { usePomodoro } from '../../../src/features/pomodoro/PomodoroProvider';
import { useSchedule } from '../../../src/features/schedule/api';
import {
  SCHEDULE_DAYS, dayEntries, nextClassMessage, scheduleStatus, statusMessage, weekdayIndex,
} from '../../../src/features/schedule/logic';
import { ScheduleDayList } from '../../../src/features/schedule/ScheduleDay';
import { HomeExplore, HomeFriends, HomeInvitations } from '../../../src/features/social/HomeSocial';
import { useNow } from '../../../src/hooks/useNow';
import { colors, fittedLabelSize, fonts, radius, sizes, spacing } from '../../../src/theme';

/** Mobile-only quick links (the website reaches these from its nav), drawn with the website's nav icons. */
const SHORTCUTS: { label: string; icon: QueezoIconName; href: string }[] = [
  { label: 'Flashcards', icon: 'flashcards', href: '/flashcards' },
  { label: 'Schedule', icon: 'schedule', href: '/schedule' },
  { label: 'Deadlines', icon: 'deadlines', href: '/deadlines' },
  { label: 'Pomodoro', icon: 'pomodoro', href: '/pomodoro' },
  { label: 'GWA', icon: 'gwa', href: '/gwa' },
];

export default function Home() {
  const router = useRouter();
  const user = useUser();
  const { api, userId, signedIn } = useApi();
  const now = useNow();
  const window = useWindowDimensions();
  // Five equal tiles inside 16px gutters with 5px gaps; the label size keeps "Flashcards" on one line.
  const tileInner = (Math.min(window.width, sizes.maxContentWidth) - 32 - 4 * 5) / 5 - 4;
  const shortcutLabel = fittedLabelSize(tileInner, window.fontScale);

  const stats = useQuery({
    queryKey: keys.dashboard(userId),
    queryFn: ({ signal }) => api.get<DashboardStats>('/api/dashboard', { signal }),
    enabled: signedIn,
  });
  const activity = useQuery({
    queryKey: keys.activity(userId),
    queryFn: ({ signal }) => api.get<Activity>('/api/dashboard/activity', { signal }),
    enabled: signedIn,
  });
  const schedule = useSchedule();
  const upcoming = useDeadlineList({ status: 'active', limit: 4 });
  const summary = useDeadlineSummary();
  const reminders = useReminders();
  const { dismissReminder } = useDeadlineWrites();
  const pomodoro = usePomodoro();

  const [picked, setPicked] = useState<number | null>(null);
  const today = weekdayIndex(now);
  const day = picked ?? (SCHEDULE_DAYS[today]?.key ?? SCHEDULE_DAYS[0].key);
  const subjects = schedule.data?.subjects ?? [];
  const format = schedule.data?.time_format ?? '12h';
  const entries = useMemo(() => dayEntries(subjects, day), [subjects, day]);
  const live = scheduleStatus(entries, day, now);
  const nextClass = nextClassMessage(subjects, format, now);

  const refreshing = stats.isRefetching || activity.isRefetching || schedule.isRefetching || upcoming.isRefetching;
  const refresh = () => {
    void stats.refetch(); void activity.refetch(); void schedule.refetch(); void upcoming.refetch(); void summary.refetch(); void reminders.refetch();
  };

  if (!user) return null;

  return (
    <ScreenContainer edges={['top', 'left', 'right']} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}>
      <View style={styles.header}>
        <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="Queezo">
          <Logo size={36} />
          <Text style={styles.brandName}>Queezo</Text>
        </View>
        <IconButton icon="search-outline" label="Search Queezo" onPress={() => router.push('/search')} />
        <Pressable accessibilityRole="button" accessibilityLabel="Open your profile" hitSlop={5} onPress={() => router.push('/profile')}>
          <Avatar baseUrl={api.baseUrl} avatar={user.avatar} size={34} />
        </Pressable>
      </View>
      <Text variant="display" style={styles.greeting}>{greeting(now)}, {user.display_name || user.username}!</Text>

      {reminders.data?.notifications.length ? (
        <Card>
          <SectionTitle title={`Reminders (${reminders.data.unread_count})`} />
          {reminders.data.notifications.slice(0, 3).map((item) => (
            <View key={item.id} style={styles.reminder}>
              <Icon name="notifications-outline" color={colors.primary} />
              <Pressable style={{ flex: 1 }} accessibilityRole="button" accessibilityLabel={`${item.title}, due ${dateTimeLabel(item.due_at, format)}`} onPress={() => router.push({ pathname: '/deadline-editor', params: { id: String(item.deadline_id) } })}>
                <Text variant="bodyStrong" numberOfLines={2}>{item.title}</Text>
                <Text variant="caption" tone="muted">Due {dateTimeLabel(item.due_at, format)}</Text>
              </Pressable>
              <IconButton icon="close" label={`Dismiss reminder for ${item.title}`} disabled={dismissReminder.isPending} onPress={() => dismissReminder.mutate(item.id)} />
            </View>
          ))}
        </Card>
      ) : null}

      <HomeInvitations />

      <View style={styles.shortcuts}>
        {SHORTCUTS.map((item) => (
          <Pressable key={item.href} accessibilityRole="button" accessibilityLabel={item.label} onPress={() => router.push(item.href as never)} style={({ pressed }) => [styles.shortcut, pressed && { backgroundColor: '#eff5ff' }]}>
            <QueezoIcon name={item.icon} size={19} color={colors.primary} />
            <Text variant="small" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.3} style={[styles.shortcutLabel, { fontSize: shortcutLabel, lineHeight: shortcutLabel * 1.3 }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>

      {pomodoro.ready && (pomodoro.state.running || pomodoro.state.remainingMs < pomodoro.state.intervalMs || pomodoro.state.awaitingStart) ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Pomodoro ${PHASE_NAMES[pomodoro.state.phase]}, ${pomodoro.text} remaining${pomodoro.state.running ? '' : ', paused'}`} onPress={() => router.push('/pomodoro')}>
          <Card>
            <View style={styles.inline}>
              <Icon name="timer-outline" color={colors.primary} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>{PHASE_NAMES[pomodoro.state.phase]} · {pomodoro.text}</Text>
              <Text variant="caption" tone="muted">{pomodoro.state.running ? 'Running' : pomodoro.state.awaitingStart ? 'Ready' : 'Paused'}</Text>
            </View>
            <ProgressBar label="Pomodoro progress" value={pomodoro.state.intervalMs - pomodoro.remaining} max={pomodoro.state.intervalMs} />
          </Card>
        </Pressable>
      ) : null}

      <Card>
        <SectionTitle title="Class Schedule" action={<Button label="Full schedule" variant="secondary" size="small" fullWidth={false} onPress={() => router.push('/schedule')} />} />
        {nextClass ? <Text variant="caption" tone="muted">{nextClass}</Text> : null}
        <DayStrip label="Day" days={SCHEDULE_DAYS} value={day} today={SCHEDULE_DAYS[today]?.key} onChange={setPicked} />
        {schedule.isPending ? <SkeletonList rows={2} label="Loading your schedule" /> : schedule.isError && !schedule.data ? (
          <ErrorState title="Couldn’t load your schedule" message={describeError(schedule.error)} onRetry={() => void schedule.refetch()} />
        ) : (
          <>
            {statusMessage(live, day, now) ? <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{statusMessage(live, day, now)}</Text> : null}
            {entries.length ? <ScheduleDayList entries={entries} format={format} states={live.byId} /> : null}
            {!subjects.length ? (
              <Button label="Add your first class" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} icon="add" onPress={() => router.push('/schedule-subject')} />
            ) : null}
          </>
        )}
      </Card>

      <Card>
        <SectionTitle title="Upcoming Deadlines" action={<Button label="View all" variant="secondary" size="small" fullWidth={false} onPress={() => router.push('/deadlines')} />} />
        {summary.data ? (
          <Text variant="caption" tone="muted">{summary.data.overdue} overdue · {summary.data.due_soon} due within 72 hours · {summary.data.in_progress} in progress</Text>
        ) : null}
        {upcoming.isPending ? <SkeletonList rows={2} label="Loading deadlines" /> : upcoming.isError && !upcoming.data ? (
          <ErrorState title="Couldn’t load deadlines" message={describeError(upcoming.error)} onRetry={() => void upcoming.refetch()} />
        ) : upcoming.data?.items.length ? (
          <View style={{ gap: spacing.sm }}>
            {upcoming.data.items.map((item) => (
              <DeadlineRow key={item.id} item={item} format={format} now={now} onPress={() => router.push({ pathname: '/deadline-editor', params: { id: String(item.id) } })} />
            ))}
          </View>
        ) : (
          <>
            <Text variant="caption" tone="muted">Nothing due. Add assignments, quizzes and exams to keep track of them.</Text>
            <Button label="Add a deadline" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} icon="add" onPress={() => router.push('/deadline-editor')} />
          </>
        )}
      </Card>
      <HomeExplore />
      <Card>
        <SectionTitle title="Study Streak" />
        {activity.isPending || stats.isPending ? (
          <View style={{ gap: spacing.sm }}><Skeleton height={30} width="40%" /><Skeleton height={14} /></View>
        ) : activity.isError || stats.isError ? (
          <ErrorState title="Couldn’t load your streak" message={describeError(activity.error ?? stats.error)} onRetry={refresh} />
        ) : (
          <>
            <Text style={styles.streakNumber} accessibilityLabel={`${activity.data.study_streak} day study streak`}>
              {activity.data.study_streak}<Text style={styles.streakUnit}> day{activity.data.study_streak === 1 ? '' : 's'} in a row</Text>
            </Text>
            <Text variant="caption" tone="muted">{streakMessage(activity.data)}</Text>
            <View style={styles.week}>
              {studyWeek(activity.data).map((item) => (
                <View key={item.key} style={styles.weekDay} accessible accessibilityLabel={`${item.key}: ${item.studied ? 'studied' : 'no study recorded'}`}>
                  <Text variant="small" style={{ color: colors.muted }}>{item.label}</Text>
                  <View style={[styles.dayDot, item.studied && styles.dayDotOn]}>
                    {item.studied ? <QueezoIcon name="book" size={14} color={colors.dotOnInk} /> : <Text variant="small" style={{ color: colors.dotInk }}>·</Text>}
                  </View>
                </View>
              ))}
            </View>
            <View style={styles.counts}>
              <Text variant="caption" tone="muted"><Text variant="caption" style={styles.countValue}>{stats.data.deck_count}</Text> decks</Text>
              <Text variant="caption" tone="muted"><Text variant="caption" style={styles.countValue}>{stats.data.card_count}</Text> flashcards</Text>
            </View>
          </>
        )}
      </Card>
      <HomeFriends />
      {reminders.isError ? <Notice tone="info" message="Reminders could not be checked. They will be checked again shortly." /> : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  // Website phone header: 36px cloud + "Queezo" in #5685d0 at 1.28rem.
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandName: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, color: colors.brand },
  // .home-greeting: wraps instead of truncating (overflow-wrap: anywhere).
  greeting: { color: colors.greeting, fontSize: 24, lineHeight: 30, letterSpacing: -0.7, marginTop: -2 },
  reminder: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  streakNumber: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 38, color: colors.streak, letterSpacing: -0.5 },
  streakUnit: { fontFamily: fonts.semibold, fontSize: 13.5, letterSpacing: 0, color: colors.streak },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  weekDay: { alignItems: 'center', gap: 4 },
  dayDot: { width: 29, height: 29, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.dotBorder, backgroundColor: colors.dotBg, alignItems: 'center', justifyContent: 'center' },
  dayDotOn: { backgroundColor: colors.dotOnBg, borderColor: colors.dotOnBorder },
  counts: { flexDirection: 'row', gap: spacing.lg, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  countValue: { fontFamily: fonts.bold, color: colors.ink },
  // Five equal columns so every label stays on one line, like the website's 5-column phone nav.
  shortcuts: { flexDirection: 'row', gap: 5 },
  shortcut: {
    flex: 1, flexBasis: 0, minWidth: 0, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 1, paddingVertical: 8,
    backgroundColor: colors.surface, borderRadius: 17, borderWidth: 1, borderColor: colors.panelBorder,
  },
  shortcutLabel: { color: '#5d6d87', textAlign: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
