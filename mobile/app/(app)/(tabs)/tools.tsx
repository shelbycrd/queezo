import { useRouter } from 'expo-router';
import { Card, ListItem, QueezoIcon, ScreenContainer, Text, type QueezoIconName } from '../../../src/components';
import { PHASE_NAMES } from '../../../src/features/pomodoro/core';
import { usePomodoro } from '../../../src/features/pomodoro/PomodoroProvider';
import { colors } from '../../../src/theme';

/** The website's nav destinations, with its nav icons. */
const TOOLS: { title: string; subtitle: string; icon: QueezoIconName; href: string }[] = [
  { title: 'Flashcards', subtitle: 'Decks, Classic and Multiple-Choice study', icon: 'flashcards', href: '/flashcards' },
  { title: 'Class Schedule', subtitle: 'Subjects, meeting times and history', icon: 'schedule', href: '/schedule' },
  { title: 'Deadline Tracker', subtitle: 'Assignments, exams and reminders', icon: 'deadlines', href: '/deadlines' },
  { title: 'Pomodoro', subtitle: 'Focus timer with tasks', icon: 'pomodoro', href: '/pomodoro' },
  { title: 'GWA Calculator', subtitle: 'Weighted average and honors', icon: 'gwa', href: '/gwa' },
];

/** Application launcher for every academic tool. */
export default function Tools() {
  const router = useRouter();
  const pomodoro = usePomodoro();
  const timer = pomodoro.ready && pomodoro.state.running ? `${PHASE_NAMES[pomodoro.state.phase]} · ${pomodoro.text}` : null;
  return (
    <ScreenContainer edges={['left', 'right']}>
      <Text variant="caption" tone="muted">Everything you need for class, in one place.</Text>
      <Card padded={false}>
        {TOOLS.map((tool) => (
          <ListItem
            key={tool.href}
            leading={<QueezoIcon name={tool.icon} size={19} color={colors.emptyIconInk} />}
            title={tool.title}
            subtitle={tool.href === '/pomodoro' && timer ? timer : tool.subtitle}
            onPress={() => router.push(tool.href as never)}
          />
        ))}
      </Card>
    </ScreenContainer>
  );
}
