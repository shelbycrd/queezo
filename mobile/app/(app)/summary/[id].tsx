import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { useApi } from '../../../src/api/hooks';
import { Button, Card, ErrorState, Icon, Notice, ScreenContainer, SkeletonList, Stat, StatGrid, Text } from '../../../src/components';
import type { ClassicSummary } from '../../../src/features/flashcards/api';
import { durationText } from '../../../src/features/flashcards/logic';
import { StudyOptionsSheet } from '../../../src/features/study/StudyOptionsSheet';
import { loadTiming, type ClassicTiming } from '../../../src/features/study/timing';
import { colors, spacing } from '../../../src/theme';

export default function ClassicSummaryScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { api, userId, signedIn } = useApi();
  const [again, setAgain] = useState(false);
  const [timing, setTiming] = useState<ClassicTiming>({ mode: 'unlimited' });
  useEffect(() => { void loadTiming(userId, id).then(setTiming); }, [userId, id]);

  const summary = useQuery({
    queryKey: ['decks', userId, 'summary', id],
    queryFn: ({ signal }) => api.get<ClassicSummary>(`/api/study/${encodeURIComponent(id)}/summary`, { signal }),
    enabled: signedIn,
  });

  if (summary.isPending) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={3} label="Loading summary" /></ScreenContainer>;
  if (summary.isError) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(summary.error)} onRetry={() => void summary.refetch()} /></ScreenContainer>;
  }
  const s = summary.data;
  const completed = s.status === 'completed';
  const deckTimeUp = !completed && timing.mode === 'timed' && timing.scope === 'deck' && (timing.deadline ?? Infinity) <= Date.now();

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <Icon name="checkmark-circle" size={56} color={colors.successText} />
        <Text variant="caption" tone="muted">{s.deck_title}</Text>
        <Text variant="title" style={{ textAlign: 'center' }}>{completed ? 'Study session complete' : 'Study session ended'}</Text>
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {completed ? 'Every card has finished its reviews. A little more knowledge, a little more confidence.' : 'Your progress is saved in your session history.'}
        </Text>
      </View>
      {deckTimeUp ? <Notice tone="info" message="Your deck time limit was reached." /> : null}
      <Card>
        <StatGrid>
          <Stat label="Cards studied" value={s.total_unique_cards} />
          <Stat label="Total reviews" value={s.total_reviews} />
          <Stat label="Time together" value={durationText(s.duration_seconds)} />
          <Stat label="Easy ratings" value={s.easy_count} />
          <Stat label="Normal ratings" value={s.normal_count} />
          <Stat label="Hard ratings" value={s.hard_count} />
        </StatGrid>
      </Card>
      <Button label="Study again" icon="refresh" onPress={() => setAgain(true)} />
      <Button label="Return to deck" variant="outline" onPress={() => router.dismissTo({ pathname: '/deck/[id]', params: { id: String(s.deck_id) } })} />
      <StudyOptionsSheet deckId={s.deck_id} visible={again} onClose={() => setAgain(false)} />
    </ScreenContainer>
  );
}
