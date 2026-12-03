import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { useUnsavedChanges } from '../../src/hooks/useUnsavedChanges';
import { Image, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import { Button, Card, ErrorState, Notice, ScreenContainer, SkeletonList, Text, TextInput, useToast } from '../../src/components';
import { useCards, useDeckWrites } from '../../src/features/flashcards/api';
import { clearDraft, differs, draftKey, isStale, readDraft, saveDraft, type Draft } from '../../src/features/flashcards/drafts';
import { CARD_TEXT_LIMIT, DECK_CARD_LIMIT, safeImageUrl } from '../../src/features/flashcards/logic';
import { pickCardPhoto } from '../../src/features/flashcards/pickPhoto';
import { haptic, playSound } from '../../src/features/settings/feedback';
import { colors, radius, spacing } from '../../src/theme';

type Side = 'front' | 'back';
const DRAFT_DELAY = 600;

/** Add or edit one two-sided card. As on the website, a card holds at most one photo. */
export default function CardEditor() {
  const params = useLocalSearchParams<{ deckId: string; cardId?: string }>();
  const deckId = Number(params.deckId);
  const cardId = params.cardId ? Number(params.cardId) : null;
  const router = useRouter();
  const toast = useToast();
  const { userId } = useApi();
  const cards = useCards(deckId);
  const { saveCard } = useDeckWrites();
  const editing = cardId ? cards.data?.find((card) => card.id === cardId) ?? null : null;

  const [text, setText] = useState({ front: '', back: '' });
  const [images, setImages] = useState<{ front: string | null; back: string | null }>({ front: null, back: null });
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [offer, setOffer] = useState<Draft | null>(null);
  const [picking, setPicking] = useState<Side | null>(null);
  const [saved, setSaved] = useState(0);
  const key = draftKey(userId, deckId, cardId);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dirty = loaded && (text.front !== (editing?.front ?? '') || text.back !== (editing?.back ?? '')
    || images.front !== (safeImageUrl(editing?.front_image) ?? null) || images.back !== (safeImageUrl(editing?.back_image) ?? null));
  const allowLeave = useUnsavedChanges(dirty && !saveCard.isPending, 'Unsaved text is kept as a draft on this device, but a new photo is not.');

  // Fill the form once the card (or the empty new-card state) is known, then offer a differing draft.
  useEffect(() => {
    if (loaded || cards.isPending || (cardId && !editing)) return;
    const base = { front: editing?.front ?? '', back: editing?.back ?? '' };
    setText(base);
    setImages({ front: safeImageUrl(editing?.front_image), back: safeImageUrl(editing?.back_image) });
    setLoaded(true);
    void readDraft(key).then((draft) => {
      if (differs(draft, base)) setOffer(draft);
      else if (draft) void clearDraft(key);
    });
  }, [cards.isPending, cardId, editing, key, loaded]);

  // Autosave text only, after a short pause, while no draft offer is pending.
  useEffect(() => {
    if (!loaded || offer) return undefined;
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const current = { front: editing?.front ?? '', back: editing?.back ?? '' };
      if (!differs({ ...text, base: null, savedAt: 0 }, current)) void clearDraft(key);
      else void saveDraft(key, { ...text, base: editing?.updated_at ?? null });
    }, DRAFT_DELAY);
    return () => clearTimeout(timer.current);
  }, [text, loaded, offer, editing, key]);

  async function choosePhoto(side: Side) {
    if (picking || saveCard.isPending) return;
    setPicking(side);
    try {
      const photo = await pickCardPhoto();
      if (!photo) return;
      // One photo per card: choosing a side's photo clears the other side's, matching the website.
      setImages(side === 'front' ? { front: photo, back: null } : { front: null, back: photo });
    } catch (failure) {
      toast.show(failure instanceof Error ? failure.message : 'This photo could not be read. Try another image.', 'error');
    } finally {
      setPicking(null);
    }
  }

  async function submit() {
    if (saveCard.isPending) return;
    setError(null);
    if (!text.front.trim() || !text.back.trim()) { setError('Write both a question and an answer before saving.'); return; }
    if ((['front', 'back'] as const).some((side) => text[side].length > CARD_TEXT_LIMIT && text[side] !== editing?.[side])) {
      setError(`Use ${CARD_TEXT_LIMIT} characters or fewer for each question and answer.`); return;
    }
    if (!editing && (cards.data?.length ?? 0) >= DECK_CARD_LIMIT) { setError('This deck has reached its 150-card limit.'); return; }
    try {
      await saveCard.mutateAsync({ deckId, cardId, body: { front: text.front, back: text.back, front_image: images.front, back_image: images.back } });
      clearTimeout(timer.current);
      await clearDraft(key);
      if (editing) {
        toast.show('Card updated.', 'success');
        allowLeave();
      router.back();
      } else {
        toast.show('Card saved. Add another or go back.', 'success');
        playSound('pageTurn');
        haptic('light');
        setText({ front: '', back: '' });
        setImages({ front: null, back: null });
        setSaved((count) => count + 1);
      }
    } catch (failure) {
      setError(describeError(failure));
    }
  }

  if (cards.isPending) return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={2} label="Loading card" /></ScreenContainer>;
  if (cards.isError || (cardId && !editing)) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        <ErrorState message={cards.isError ? describeError(cards.error) : 'This card was not found in this deck.'} onRetry={() => void cards.refetch()} />
      </ScreenContainer>
    );
  }

  const photoBlock = (side: Side) => (
    images[side] ? (
      <View style={{ gap: spacing.sm }}>
        <Image source={{ uri: images[side]! }} resizeMode="contain" style={styles.photo} accessibilityLabel={`${side === 'front' ? 'Question' : 'Answer'} photo`} />
        <Button label="Remove photo" variant="destructive" icon="close" onPress={() => setImages({ ...images, [side]: null })} />
      </View>
    ) : (
      <Button label={side === 'front' ? 'Add question photo' : 'Add answer photo'} variant="outline" icon="image-outline" loading={picking === side} disabled={!!picking} onPress={() => void choosePhoto(side)} />
    )
  );

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: editing ? 'Edit flashcard' : 'New flashcard' }} />
      {offer ? (
        <Card>
          <Text variant="bodyStrong">Restore your unsaved draft?</Text>
          {isStale(offer, editing?.updated_at) ? <Text variant="caption" tone="danger">This card changed after the draft was saved.</Text> : null}
          <View style={styles.row}>
            <Button label="Restore" fullWidth={false} style={{ flexGrow: 1 }} onPress={() => { setText({ front: offer.front, back: offer.back }); setOffer(null); }} />
            <Button label="Discard" variant="outline" fullWidth={false} style={{ flexGrow: 1 }} onPress={() => { void clearDraft(key); setOffer(null); }} />
          </View>
        </Card>
      ) : null}
      <Card>
        <TextInput label="Question" value={text.front} onChangeText={(front) => setText({ ...text, front })} multiline
          hint={`${text.front.length} / ${CARD_TEXT_LIMIT}. Start lines with "- " or "1. " for lists.`}
          maxLength={Math.max(CARD_TEXT_LIMIT, editing?.front.length ?? 0)} />
        {photoBlock('front')}
      </Card>
      <Card>
        <TextInput label="Answer" value={text.back} onChangeText={(back) => setText({ ...text, back })} multiline
          hint={`${text.back.length} / ${CARD_TEXT_LIMIT}`} maxLength={Math.max(CARD_TEXT_LIMIT, editing?.back.length ?? 0)} />
        {photoBlock('back')}
      </Card>
      <Text variant="caption" tone="muted">Photos are resized to fit the 1.5 MB limit. One photo per card. Links are not allowed in cards.</Text>
      <Notice message={error} />
      <Button label={editing ? 'Save changes' : 'Save card'} icon="checkmark" loading={saveCard.isPending} disabled={!!picking} onPress={() => void submit()} />
      <Button label={saved && !editing ? 'Done' : 'Cancel'} variant="outline" disabled={saveCard.isPending} onPress={() => router.back()} />
      <Text variant="caption" style={{ color: colors.muted }}>Unsaved text is kept as a draft on this device.</Text>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  photo: { width: '100%', height: 180, borderRadius: radius.sm, backgroundColor: colors.surfaceMuted },
});
