import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { useApi } from '../../../src/api/hooks';
import { Button, Card, CardContent, ErrorState, ScreenContainer, SkeletonList, Text, useToast } from '../../../src/components';
import { plural } from '../../../src/features/flashcards/logic';
import { useSharedDeck, useSocialWrites } from '../../../src/features/social/api';
import { useRecordVisit } from '../../../src/features/search/logic';
import { StudyOptionsSheet } from '../../../src/features/study/StudyOptionsSheet';
import { colors, spacing } from '../../../src/theme';

/** A public or unlisted deck by its share token: read, study, copy into your decks, share. */
export default function SharedDeckScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const deck = useSharedDeck(token);
  useRecordVisit(deck.data ? `shared:${token}` : null);
  const { copyDeck } = useSocialWrites();
  const [studying, setStudying] = useState(false);

  if (deck.isPending) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={4} label="Loading shared deck" /></ScreenContainer>;
  if (deck.isError || !deck.data) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        <ErrorState title="Deck unavailable" message={describeError(deck.error)} onRetry={() => void deck.refetch()} />
      </ScreenContainer>
    );
  }
  const d = deck.data;
  const link = `${api.baseUrl}/shared/${encodeURIComponent(token)}`;

  async function copy() {
    try {
      const created = await copyDeck.mutateAsync(token);
      toast.show(`Copied “${created.title}” to your decks.`, 'success');
      router.push({ pathname: '/deck/[id]', params: { id: String(created.id) } });
    } catch (error) { toast.show(describeError(error), 'error'); }
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: d.title }} />
      <View style={{ gap: spacing.xs }}>
        <Text variant="title">{d.title}</Text>
        <Text tone="muted">{plural(d.card_count, 'card')} · {d.visibility === 'public' ? 'Public' : 'Unlisted'}</Text>
      </View>
      <Button label="Study" icon="play" disabled={!d.card_count} onPress={() => setStudying(true)} />
      <Button label="Copy to my decks" icon="copy-outline" variant="secondary" loading={copyDeck.isPending} onPress={() => void copy()} />
      <Button label="Share link" icon="share-outline" variant="outline" onPress={() => void Share.share({ message: link, url: link })} />
      <Text variant="caption" tone="muted">A copy is private and fully yours to edit. Study history for shared decks stays on this account.</Text>
      {(d.cards ?? []).map((card, index) => (
        <Card key={index}>
          <Text variant="caption" tone="muted">Card {index + 1} · Question</Text>
          <CardContent text={card.front} image={card.front_image} />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <Text variant="caption" tone="muted">Answer</Text>
          <CardContent text={card.back} image={card.back_image} />
        </Card>
      ))}
      <StudyOptionsSheet sharedToken={token} visible={studying} onClose={() => setStudying(false)} />
    </ScreenContainer>
  );
}
