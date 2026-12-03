import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { Button, CardContent, ErrorState, Icon, ProgressBar, ScreenContainer, SkeletonList, Text } from '../../../src/components';
import { shuffle } from '../../../src/features/social/practice';
import { useSharedDeck } from '../../../src/features/social/api';
import { colors, radius, spacing } from '../../../src/theme';

/**
 * Classic practice of a shared deck. Like the website's SharedStudyView it runs on the device only:
 * cards are shuffled, revealed and advanced locally, with no ratings, session or history on the server.
 */
export default function SharedPractice() {
  const params = useLocalSearchParams<{ token: string; scope?: string; seconds?: string }>();
  const router = useRouter();
  const deck = useSharedDeck(params.token);
  const scope = params.scope === 'deck' || params.scope === 'question' ? params.scope : null;
  const seconds = scope ? Number(params.seconds) : 0;
  const timed = scope !== null && Number.isInteger(seconds) && seconds >= 1 && seconds <= 10800;
  const cards = useMemo(() => (deck.data?.cards ? shuffle(deck.data.cards) : []), [deck.data]);
  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [done, setDone] = useState(false);
  const [expired, setExpired] = useState(false);
  const [now, setNow] = useState(Date.now());
  const deadline = useRef(0);

  useEffect(() => {
    if (timed && cards.length && !deadline.current) deadline.current = Date.now() + seconds * 1000;
  }, [timed, cards.length, seconds]);

  useEffect(() => {
    if (!timed || done) return undefined;
    const timer = setInterval(() => {
      if (AppState.currentState !== 'active' || !deadline.current) return;
      const current = Date.now();
      setNow(current);
      if (deadline.current > current) return;
      if (scope === 'deck') { setExpired(true); setDone(true); }
      else setRevealed(true);
    }, 250);
    return () => clearInterval(timer);
  }, [timed, done, scope]);

  if (deck.isPending) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={2} label="Loading deck" /></ScreenContainer>;
  if (deck.isError || !cards.length) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={deck.isError ? describeError(deck.error) : 'This deck has no cards.'} onRetry={() => void deck.refetch()} /></ScreenContainer>;
  }

  function advance() {
    const next = index + 1;
    if (next >= cards.length) { setDone(true); return; }
    setIndex(next);
    setRevealed(false);
    if (scope === 'question') deadline.current = Date.now() + seconds * 1000;
  }

  if (done) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        <View style={{ alignItems: 'center', gap: spacing.sm }}>
          <Icon name="checkmark-circle" size={56} color={colors.successText} />
          <Text variant="title" style={{ textAlign: 'center' }}>{expired ? 'Time is up' : 'Practice complete'}</Text>
          <Text tone="muted" style={{ textAlign: 'center' }}>{expired ? `You reached the deck time limit after ${index} of ${cards.length} cards.` : `You went through all ${cards.length} cards.`}</Text>
        </View>
        <Button label="Back to deck" onPress={() => router.back()} />
      </ScreenContainer>
    );
  }

  const card = cards[index];
  const remaining = timed ? Math.max(0, Math.ceil((deadline.current - now) / 1000)) : null;
  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <View style={styles.row}>
        <Text variant="label" tone="muted" style={{ flex: 1 }}>Card {index + 1} of {cards.length}</Text>
        {remaining !== null ? <Text variant="bodyStrong">⏱ {String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</Text> : null}
      </View>
      <ProgressBar label="Practice progress" value={index} max={cards.length} />
      <Pressable accessibilityRole="button" accessibilityLabel={revealed ? 'Answer shown' : 'Reveal the answer'} disabled={revealed} onPress={() => setRevealed(true)} style={styles.flash}>
        <Text variant="caption" tone="muted">Question</Text>
        <CardContent text={card.front} image={card.front_image} variant="heading" />
        {revealed ? (
          <>
            <View style={{ height: 1, backgroundColor: colors.line }} />
            <Text variant="caption" tone="muted">Answer</Text>
            <CardContent text={card.back} image={card.back_image} variant="bodyStrong" />
          </>
        ) : <Text tone="primary" variant="label" style={{ textAlign: 'center' }}>Tap to reveal the answer</Text>}
      </Pressable>
      {revealed ? <Button label={index + 1 < cards.length ? 'Next card' : 'Finish'} icon="arrow-forward" onPress={advance} />
        : <Button label="Reveal answer" icon="eye-outline" onPress={() => setRevealed(true)} />}
      <Button label="End practice" variant="outline" onPress={() => router.back()} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  flash: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.lg, gap: spacing.sm, minHeight: 220 },
});
