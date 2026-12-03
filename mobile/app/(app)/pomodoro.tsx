import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import {
  Badge, Button, Card, Chip, Icon, IconButton, Notice, ProgressBar, ScreenContainer, SectionTitle, Text, TextInput, useToast,
} from '../../src/components';
import { randomId } from '../../src/features/flashcards/logic';
import {
  PHASE_NAMES, addTask, currentTask, nextTask, pauseTimer, removeTask, resetTimer, setSettings, skipPhase, startTimer, type Phase,
} from '../../src/features/pomodoro/core';
import { usePomodoro } from '../../src/features/pomodoro/PomodoroProvider';
import { haptic, playSound } from '../../src/features/settings/feedback';
import { useDevice } from '../../src/features/settings/DeviceProvider';
import { colors, radius, spacing } from '../../src/theme';

const PHASES = Object.keys(PHASE_NAMES) as Phase[];
const SETTING_LABELS: Record<Phase, string> = { study: 'Study timer', short: 'Short break', long: 'Long break' };

export default function Pomodoro() {
  const toast = useToast();
  const { ready, state, remaining, text, storageAvailable, alert, dismissAlert, act } = usePomodoro();
  const device = useDevice();
  const router = useRouter();
  const [settings, setSettingsDraft] = useState<Record<Phase, string> | null>(null);
  const [title, setTitle] = useState('');
  const [target, setTarget] = useState('2');
  const [adding, setAdding] = useState(false);

  const run = (action: Parameters<typeof act>[0], options?: Parameters<typeof act>[1]) =>
    act(action, options).catch((error: Error) => toast.show(error.message, 'error'));

  if (!ready) return <ScreenContainer edges={['bottom', 'left', 'right']} centered><Text tone="muted">Loading your timer…</Text></ScreenContainer>;

  const selected = state.phase === 'study' ? currentTask(state) : nextTask(state);
  const taskLabel = state.awaitingStart || state.phase !== 'study' || (state.running && !state.assignedTaskId) ? 'Up next' : 'Current task';
  const actionLabel = state.running ? 'Pause' : state.awaitingStart ? `Start ${PHASE_NAMES[state.phase].toLowerCase()}`
    : state.remainingMs < state.intervalMs ? 'Resume' : 'Start';
  const draft = settings ?? { study: String(state.settings.study), short: String(state.settings.short), long: String(state.settings.long) };
  const remainingTasks = state.tasks.filter((item) => item.completed < item.target).length;

  async function saveTimers() {
    try {
      await act((value) => setSettings(value, draft));
      setSettingsDraft(null);
      toast.show('Timers saved. Reset to apply to this interval now.', 'success');
    } catch (error) { toast.show((error as Error).message, 'error'); }
  }

  async function queueTask() {
    if (adding) return;
    setAdding(true);
    try {
      await act((value) => addTask(value, { id: randomId(), title, target: Number(target) }));
      setTitle('');
    } catch (error) { toast.show((error as Error).message, 'error'); }
    finally { setAdding(false); }
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      {!storageAvailable ? <Notice message="Device storage is unavailable. Your timer and tasks will last only while the app stays open." /> : null}
      {alert ? (
        <Card style={{ borderColor: colors.focus }}>
          <View style={styles.row}>
            <Icon name="notifications" color={colors.primary} />
            <Text variant="bodyStrong" style={{ flex: 1 }}>{alert.title}</Text>
            <IconButton icon="close" label="Dismiss timer alert" onPress={dismissAlert} />
          </View>
          <Text>{alert.message}</Text>
        </Card>
      ) : null}

      <Card>
        <View style={styles.modes} accessibilityLabel="Timer intervals">
          {PHASES.map((phase) => (
            <View key={phase} style={[styles.mode, phase === state.phase && styles.modeOn]} accessibilityState={{ selected: phase === state.phase }}>
              <Text variant="label" style={{ color: phase === state.phase ? colors.onPrimary : colors.muted }}>{PHASE_NAMES[phase]}</Text>
            </View>
          ))}
        </View>
        <Text style={styles.time} accessibilityRole="timer" accessibilityLabel={`${PHASE_NAMES[state.phase]}, ${text} remaining`}>{text}</Text>
        <ProgressBar label="Current timer progress" value={Math.max(0, state.intervalMs - remaining)} max={state.intervalMs} />
        <Text tone="muted" style={{ textAlign: 'center' }}>{selected ? `${taskLabel}: ${selected.title}` : 'Free study · add a task whenever you need one'}</Text>
        <View style={styles.controls}>
          <Button label="Reset" variant="outline" fullWidth={false} onPress={() => void run(resetTimer)} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={actionLabel}
            onPress={() => {
              playSound('timerPress');
              haptic('light');
              if (!state.running && device.preferences.pomodoroNotifications && device.permission === 'undetermined') void device.askPermission();
              void run((value) => (value.running ? pauseTimer(value) : startTimer(value)), { skipOnCompletion: true });
            }}
            style={({ pressed }) => [styles.toggle, pressed && { backgroundColor: colors.primaryPressed }]}
          >
            <Icon name={state.running ? 'pause' : 'play'} size={32} color={colors.onPrimary} />
          </Pressable>
          <Button label="Skip" variant="outline" fullWidth={false} onPress={() => void run((value) => { skipPhase(value); dismissAlert(); }, { skipOnCompletion: true })} />
        </View>
        <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>{actionLabel === 'Pause' ? 'Running' : actionLabel}</Text>
        <View style={styles.row}>
          <Text style={{ flex: 1 }}>{state.completedInCycle} of 4 study sessions complete</Text>
          <Text tone="muted">{state.totalPomodoros} total</Text>
        </View>
        <View style={styles.dots} accessibilityLabel={`${state.completedInCycle} of 4 study sessions completed this cycle`}>
          {[1, 2, 3, 4].map((n) => (
            <View key={n} style={[styles.dot, n <= state.completedInCycle && styles.dotOn]}>
              <Text variant="label" style={{ color: n <= state.completedInCycle ? colors.onPrimary : colors.muted }}>{n}</Text>
            </View>
          ))}
        </View>
        <Text variant="caption" tone="muted">Four study sessions, then a long break. Start each next phase when you’re ready.</Text>
      </Card>

      <Card>
        <SectionTitle title="Tasks" action={<Text tone="muted">{remainingTasks} remaining</Text>} />
        <Text variant="caption" tone="muted">Set your pomodoros. We'll take care of moving to the next task.</Text>
        <TextInput label="Task" value={title} onChangeText={setTitle} maxLength={160} placeholder="e.g. Do assignment" returnKeyType="done" onSubmitEditing={() => void queueTask()} />
        <View style={styles.row}>
          {[1, 2, 4].map((n) => <Chip key={n} label={`${n} ${n === 1 ? 'pomodoro' : 'pomodoros'}`} selected={target === String(n)} onPress={() => setTarget(String(n))} />)}
        </View>
        <TextInput label="Pomodoros needed (1–99)" value={target} onChangeText={setTarget} keyboardType="number-pad" maxLength={2} />
        <Button label="Add task" icon="add" loading={adding} onPress={() => void queueTask()} />
        {state.tasks.length ? state.tasks.map((item) => {
          const done = item.completed === item.target;
          const active = !done && selected?.id === item.id;
          const badge = done ? 'Done' : active ? (state.phase === 'study' && !state.awaitingStart ? 'Current' : 'Next') : 'Queued';
          const locked = state.assignedTaskId === item.id;
          return (
            <View key={item.id} style={[styles.task, active && { borderColor: colors.focus }, done && { opacity: 0.7 }]}>
              <View style={styles.row}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>{item.title}</Text>
                <Badge label={badge} tone={done ? 'success' : active ? 'info' : 'neutral'} />
              </View>
              <View style={styles.row}>
                <Text variant="caption" tone="muted" style={{ flex: 1 }}>{item.completed} / {item.target} pomodoros</Text>
                <Button label="Remove" variant="destructive" fullWidth={false} disabled={locked} accessibilityHint={locked ? 'Reset the study timer to remove this task' : undefined}
                  onPress={() => void run((value) => removeTask(value, item.id))} />
              </View>
              <ProgressBar label={`Progress for ${item.title}`} value={item.completed} max={item.target} />
            </View>
          );
        }) : (
          <View style={{ gap: spacing.xxs }}>
            <Text>No tasks queued yet.</Text>
            <Text variant="caption" tone="muted">Add a task above or start a free study session.</Text>
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle title="Timer settings" action={<Text tone="muted">minutes</Text>} />
        <View style={styles.row}>
          {PHASES.map((phase) => (
            <View key={phase} style={{ flex: 1 }}>
              <TextInput label={SETTING_LABELS[phase]} value={draft[phase]} keyboardType="decimal-pad" maxLength={6}
                onChangeText={(value) => setSettingsDraft({ ...draft, [phase]: value.replace(',', '.') })} />
            </View>
          ))}
        </View>
        <Text variant="caption" tone="muted">New durations apply to the next interval. Reset applies them to the current timer. You can use decimals for small timers.</Text>
        <Button label="Save timers" variant="secondary" onPress={() => void saveTimers()} />
      </Card>

      <Card>
        <SectionTitle title="Timer alerts" />
        <Text tone="muted">
          The timer keeps counting while Queezo is in the background, and finished intervals are credited when you return.
          {device.preferences.pomodoroNotifications && device.permission === 'granted'
            ? ' A notification tells you when an interval ends, even if Queezo is closed.'
            : device.permission === 'denied' ? ' Notifications are blocked in system settings, so only the in-app alert appears.'
              : ' Allow notifications to hear when an interval ends while Queezo is closed.'}
        </Text>
        <Button label="Sounds & notifications" variant="outline" icon="settings-outline" onPress={() => router.push('/settings')} />
        <Text variant="caption" tone="muted">Your settings and tasks stay saved on this device for this account.</Text>
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  modes: { flexDirection: 'row', gap: spacing.xs, justifyContent: 'center' },
  mode: { paddingHorizontal: spacing.md, paddingVertical: spacing.xs, borderRadius: radius.pill, backgroundColor: colors.lavender },
  modeOn: { backgroundColor: colors.primary },
  time: { fontSize: 64, lineHeight: 76, textAlign: 'center', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.lg },
  toggle: { width: 76, height: 76, borderRadius: radius.pill, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  dots: { flexDirection: 'row', gap: spacing.sm, justifyContent: 'center' },
  dot: { width: 36, height: 36, borderRadius: radius.pill, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' },
  dotOn: { backgroundColor: colors.primary },
  task: { borderWidth: 1, borderColor: colors.line, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
});
