import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { describeError } from '../../../src/api/errors';
import { keys, useApi } from '../../../src/api/hooks';
import { useUser } from '../../../src/auth/AuthProvider';
import {
  BottomSheet, Button, Card, DayStrip, ErrorState, Icon, IconButton, Logo, PageHeader, ProgressBar, QueezoIcon, ScreenContainer,
  SectionTitle, Skeleton, SkeletonList, Text, TextAction, type QueezoIconName,
} from '../../../src/components';
import { useDeadlineList, useReminders } from '../../../src/features/deadlines/api';
import { DeadlineRow } from '../../../src/features/deadlines/DeadlineRow';
import { greeting, streakMessage, studyWeek, type Activity, type DashboardStats } from '../../../src/features/home/logic';
import { NotificationsSheet, useNotificationCount } from '../../../src/features/home/NotificationsSheet';
import { PHASE_NAMES } from '../../../src/features/pomodoro/core';
import { usePomodoro } from '../../../src/features/pomodoro/PomodoroProvider';
import { useSchedule } from '../../../src/features/schedule/api';
import {
  SCHEDULE_DAYS, dayEntries, nextClassMessage, scheduleStatus, statusMessage, weekdayIndex,
} from '../../../src/features/schedule/logic';
import { ScheduleDayList } from '../../../src/features/schedule/ScheduleDay';
import { HomeExplore, HomeFriends } from '../../../src/features/social/HomeSocial';
import { useNow } from '../../../src/hooks/useNow';
import { colors, fittedLabelSize, fonts, radius, sizes, spacing } from '../../../src/theme';

/** Quick links to the academic tools, drawn with the website's nav icons. */
const SHORTCUTS: { label: string; name: string; icon: QueezoIconName; href: string }[] = [
  { label: 'Decks', name: 'Decks', icon: 'flashcards', href: '/flashcards' },
  { label: 'Schedule', name: 'Class Schedule', icon: 'schedule', href: '/schedule' },
  { label: 'Deadlines', name: 'Deadline Tracker', icon: 'deadlines', href: '/deadlines' },
  { label: 'Timer', name: 'Pomodoro timer', icon: 'pomodoro', href: '/pomodoro' },
  { label: 'GWA', name: 'GWA Calculator', icon: 'gwa', href: '/gwa' },
];

export default function Home() {
  const router = useRouter();
  const user = useUser();
  const { api, userId, signedIn } = useApi();
  const now = useNow();
  const window = useWindowDimensions();
  // Five equal tiles inside 16px gutters with 6px gaps; the label size keeps every label on one line.
  const insets = useSafeAreaInsets();
  const tileInner = (Math.min(window.width - insets.left - insets.right - 32, sizes.maxContentWidth) - 4 * 6) / 5 - 4;
  const shortcutLabel = fittedLabelSize(tileInner, window.fontScale, 11.5);
  const [notifying, setNotifying] = useState(false);
  const [streakOpen, setStreakOpen] = useState(false);
  const notifications = useNotificationCount();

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
  const reminders = useReminders();
  const pomodoro = usePomodoro();

  const [picked, setPicked] = useState<number | null>(null);
  const today = weekdayIndex(now);
  const day = picked ?? (SCHEDULE_DAYS[today]?.key ?? SCHEDULE_DAYS[0].key);
  const subjects = schedule.data?.subjects ?? [];
  const format = schedule.data?.time_format ?? '12h';
  const entries = useMemo(() => dayEntries(subjects, day), [subjects, day]);
  const live = scheduleStatus(entries, day, now);
  const status = statusMessage(live, day, now);
  const nextClass = nextClassMessage(subjects, format, now);

  const refreshing = stats.isRefetching || activity.isRefetching || schedule.isRefetching || upcoming.isRefetching;
  const refresh = () => {
    void stats.refetch(); void activity.refetch(); void schedule.refetch(); void upcoming.refetch(); void reminders.refetch();
  };

  if (!user) return null;
  const streak = activity.data?.study_streak;

  return (
    <ScreenContainer edges={['top', 'left', 'right']} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}>
      <PageHeader
        leading={(
          <View style={styles.brand} accessible accessibilityRole="header" accessibilityLabel="Queezo">
            <Logo size={34} />
            <Text style={styles.brandName} numberOfLines={1}>Queezo</Text>
          </View>
        )}
        actions={(
          <>
            <IconButton outlined icon="search-outline" label="Search Queezo" onPress={() => router.push('/search')} />
            <IconButton outlined icon="notifications-outline" label="Notifications" badge={notifications} onPress={() => setNotifying(true)} />
            <IconButton outlined icon="settings-outline" label="Settings" onPress={() => router.push('/settings-hub')} />
          </>
        )}
      />

      <View style={styles.greetingRow}>
        <Text variant="display" style={styles.greeting}>{greeting(now)}, {user.display_name || user.username}!</Text>
        {typeof streak === 'number' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`${streak} day study streak`} accessibilityHint="Shows this week’s study activity"
            hitSlop={8} onPress={() => setStreakOpen(true)} style={({ pressed }) => [styles.streak, pressed && { backgroundColor: colors.lavender }]}>
            <Icon name="flame-outline" size={15} color={colors.streak} />
            <Text variant="label" style={{ color: colors.streak }}>{streak}</Text>
          </Pressable>
        ) : null}
      </View>

      <Card>
        <SectionTitle title="Class Schedule" action={<IconButton icon="chevron-forward" label="Open Class Schedule" onPress={() => router.push('/schedule')} />} />
        <DayStrip label="Day" days={SCHEDULE_DAYS} value={day} today={SCHEDULE_DAYS[today]?.key} onChange={setPicked} />
        {schedule.isPending ? <SkeletonList rows={2} label="Loading your schedule" /> : schedule.isError && !schedule.data ? (
          <ErrorState title="Couldn’t load your schedule" message={describeError(schedule.error)} onRetry={() => void schedule.refetch()} />
        ) : !subjects.length ? (
          <Button label="Add a class" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} icon="add" onPress={() => router.push('/schedule-subject')} />
        ) : entries.length ? (
          <>
            {status ? <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{status}</Text> : null}
            <ScheduleDayList entries={entries} format={format} states={live.byId} />
          </>
        ) : (
          <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{status || 'No classes this day.'}{nextClass ? ` ${nextClass}` : ''}</Text>
        )}
      </Card>

      <View style={styles.shortcuts}>
        {SHORTCUTS.map((item) => (
          <Pressable key={item.href} accessibilityRole="button" accessibilityLabel={item.name} onPress={() => router.push(item.href as never)}
            style={({ pressed }) => [styles.shortcut, pressed && { backgroundColor: '#eff5ff' }]}>
            <View style={styles.shortcutIcon}><QueezoIcon name={item.icon} size={19} color={colors.primary} /></View>
            <Text variant="small" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} maxFontSizeMultiplier={1.3}
              style={[styles.shortcutLabel, { fontSize: shortcutLabel, lineHeight: shortcutLabel * 1.3 }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>


      <Card>
        <SectionTitle title="Upcoming Deadlines" action={<TextAction label="View all" accessibilityLabel="View all deadlines" onPress={() => router.push('/deadlines')} />} />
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
            <Text variant="caption" tone="muted">Nothing due right now.</Text>
            <Button label="Add deadline" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} icon="add" onPress={() => router.push('/deadline-editor')} />
          </>
        )}
      </Card>

      <HomeExplore />
      {pomodoro.ready && (pomodoro.state.running || pomodoro.state.remainingMs < pomodoro.state.intervalMs || pomodoro.state.awaitingStart) ? (
        <Pressable accessibilityRole="button" accessibilityLabel={`Pomodoro ${PHASE_NAMES[pomodoro.state.phase]}, ${pomodoro.text} remaining${pomodoro.state.running ? '' : ', paused'}`} onPress={() => router.push('/pomodoro')}>
          <Card>
            <View style={styles.inline}>
              <QueezoIcon name="pomodoro" size={18} color={colors.primary} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>{PHASE_NAMES[pomodoro.state.phase]} · {pomodoro.text}</Text>
              <Text variant="caption" tone="muted">{pomodoro.state.running ? 'Running' : pomodoro.state.awaitingStart ? 'Ready' : 'Paused'}</Text>
            </View>
            <ProgressBar label="Pomodoro progress" value={pomodoro.state.intervalMs - pomodoro.remaining} max={pomodoro.state.intervalMs} />
          </Card>
        </Pressable>
      ) : null}
      <HomeFriends />

      <NotificationsSheet visible={notifying} onClose={() => setNotifying(false)} timeFormat={format} />
      <BottomSheet visible={streakOpen} onClose={() => setStreakOpen(false)} title="Study Streak">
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
      </BottomSheet>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  // Website phone header: cloud logo + "Queezo" in #5685d0.
  brand: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  brandName: { fontFamily: fonts.semibold, fontSize: 20, lineHeight: 26, color: colors.brand, flexShrink: 1 },
  greetingRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  // .home-greeting: wraps instead of truncating.
  greeting: { flex: 1, color: colors.greeting, fontSize: 23, lineHeight: 29, letterSpacing: -0.6 },
  // Compact streak indicator in the website's streak blue; opens the full week view.
  streak: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, minHeight: 32, borderRadius: radius.pill, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.buttonBorder },
  streakNumber: { fontFamily: fonts.bold, fontSize: 32, lineHeight: 38, color: colors.streak, letterSpacing: -0.5 },
  streakUnit: { fontFamily: fonts.semibold, fontSize: 13.5, letterSpacing: 0, color: colors.streak },
  week: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 2 },
  weekDay: { alignItems: 'center', gap: 4 },
  dayDot: { width: 29, height: 29, borderRadius: radius.pill, borderWidth: 1, borderColor: colors.dotBorder, backgroundColor: colors.dotBg, alignItems: 'center', justifyContent: 'center' },
  dayDotOn: { backgroundColor: colors.dotOnBg, borderColor: colors.dotOnBorder },
  counts: { flexDirection: 'row', gap: spacing.lg, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.line },
  countValue: { fontFamily: fonts.bold, color: colors.ink },
  // Five equal columns so every label stays on one line.
  shortcuts: { flexDirection: 'row', gap: 6 },
  shortcut: { flex: 1, flexBasis: 0, minWidth: 0, minHeight: 64, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 1, paddingVertical: 8 },
  shortcutIcon: { width: 42, height: 42, borderRadius: 15, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.panelBorder, alignItems: 'center', justifyContent: 'center' },
  shortcutLabel: { color: '#5d6d87', textAlign: 'center' },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
