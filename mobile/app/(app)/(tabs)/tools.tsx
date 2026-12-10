import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { PageHeader, QueezoIcon, ScreenContainer, Text, type QueezoIconName } from '../../../src/components';
import { PHASE_NAMES } from '../../../src/features/pomodoro/core';
import { usePomodoro } from '../../../src/features/pomodoro/PomodoroProvider';
import { colors, fonts, radius, shadows, spacing } from '../../../src/theme';

/** Every academic tool, as the website's application cards (styles.css .tool-card), two per row. */
const TOOLS: { title: string; meta: string; icon: QueezoIconName; href: string; tint: string; ink: string }[] = [
  { title: 'Decks', meta: 'Flashcards & study', icon: 'flashcards', href: '/flashcards', tint: '#dee9fa', ink: '#5b86cb' },
  { title: 'Class Schedule', meta: 'Classes & history', icon: 'schedule', href: '/schedule', tint: '#dceee2', ink: '#5f9a78' },
  { title: 'Deadlines', meta: 'Tasks & reminders', icon: 'deadlines', href: '/deadlines', tint: '#f8e1d5', ink: '#b07a5f' },
  { title: 'Pomodoro', meta: 'Focus timer', icon: 'pomodoro', href: '/pomodoro', tint: '#f5dfe7', ink: '#b0738a' },
  { title: 'GWA Calculator', meta: 'Weighted average', icon: 'gwa', href: '/gwa', tint: '#e7def7', ink: '#8a72b3' },
];

export default function Tools() {
  const router = useRouter();
  const pomodoro = usePomodoro();
  const timer = pomodoro.ready && pomodoro.state.running ? `${PHASE_NAMES[pomodoro.state.phase]} · ${pomodoro.text}` : null;
  const rows = [TOOLS.slice(0, 2), TOOLS.slice(2, 4), TOOLS.slice(4)];
  return (
    <ScreenContainer edges={['top', 'left', 'right']}>
      <PageHeader title="Tools" />
      {rows.map((row) => (
        <View key={row[0].href} style={styles.row}>
          {row.map((tool) => {
            const meta = tool.href === '/pomodoro' && timer ? timer : tool.meta;
            return (
              <Pressable key={tool.href} accessibilityRole="button" accessibilityLabel={`${tool.title}, ${meta}`} onPress={() => router.push(tool.href as never)}
                style={({ pressed }) => [styles.card, pressed && { backgroundColor: colors.surfaceMuted }]}>
                <View style={[styles.icon, { backgroundColor: tool.tint }]}><QueezoIcon name={tool.icon} size={22} color={tool.ink} /></View>
                <Text variant="bodyStrong" numberOfLines={2} style={styles.title}>{tool.title}</Text>
                <Text variant="caption" tone={timer && tool.href === '/pomodoro' ? 'primary' : 'muted'} numberOfLines={1}>{meta}</Text>
              </Pressable>
            );
          })}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      ))}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: 10 },
  card: {
    flex: 1, minWidth: 0, minHeight: 124, padding: spacing.md, gap: 3, backgroundColor: colors.surface,
    borderRadius: radius.lg, borderWidth: 1, borderColor: colors.panelBorder, ...shadows.card,
  },
  icon: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 8 },
  title: { fontFamily: fonts.bold, fontSize: 15, lineHeight: 20, color: colors.ink },
});
