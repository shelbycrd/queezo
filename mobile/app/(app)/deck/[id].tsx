import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { describeError } from '../../../src/api/errors';
import { useApi } from '../../../src/api/hooks';
import {
  Badge, BottomSheet, Button, Card, CardContent, Chip, ChipRow, ConfirmDialog, EmptyState, ErrorState, Icon, IconButton,
  Notice, OptionSheet, ScreenContainer, SectionTitle, SelectField, SkeletonList, Text, TextInput, useToast,
} from '../../../src/components';
import { useDecks } from '../../../src/features/decks/api';
import { useCards, useDeck, useDeckWrites, useRecentSessions } from '../../../src/features/flashcards/api';
import {
  CARD_PAGE_SIZE, DECK_CARD_LIMIT, DECK_TITLE_LIMIT, VISIBILITY, allEligible, durationText, filterCards, moveMessage, plural, toggled,
  type Card as FlashCard, type Visibility,
} from '../../../src/features/flashcards/logic';
import { SESSION_LABELS } from '../../../src/features/study/multipleChoice';
import { useRecordVisit } from '../../../src/features/search/logic';
import { StudyOptionsSheet } from '../../../src/features/study/StudyOptionsSheet';
import { colors, radius, spacing } from '../../../src/theme';

const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY) as Visibility[]).map((value) => ({ value, label: `${VISIBILITY[value].label} — ${VISIBILITY[value].hint}` }));
const CLASSIC_LABELS = { active: 'In progress', completed: 'Completed', exited: 'Exited' } as const;

export default function DeckScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const deckId = Number(params.id);
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const deck = useDeck(deckId);
  useRecordVisit(deck.data ? `deck:${deckId}` : null);
  const cards = useCards(deckId);
  const sessions = useRecentSessions(deckId);
  const allDecks = useDecks();
  const writes = useDeckWrites();

  const [query, setQuery] = useState('');
  const [order, setOrder] = useState<'desc' | 'asc'>('desc');
  const [page, setPage] = useState(1);
  const [studying, setStudying] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [renameError, setRenameError] = useState<string | null>(null);
  const [confirmDeck, setConfirmDeck] = useState(false);
  const [confirmCard, setConfirmCard] = useState<FlashCard | null>(null);
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<number[]>([]);
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [moving, setMoving] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);

  const all = cards.data ?? [];
  const matches = useMemo(() => filterCards(all, query, order), [all, query, order]);
  const pageCount = Math.max(1, Math.ceil(matches.length / CARD_PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const shown = matches.slice((currentPage - 1) * CARD_PAGE_SIZE, currentPage * CARD_PAGE_SIZE);
  const numberOf = (card: FlashCard) => [...all].sort((a, b) => a.id - b.id).findIndex((item) => item.id === card.id) + 1;
  const full = all.length >= DECK_CARD_LIMIT;
  const busy = writes.update.isPending || writes.remove.isPending;

  if (deck.isPending || cards.isPending) {
    return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={5} label="Loading deck" /></ScreenContainer>;
  }
  if (deck.isError || cards.isError || !deck.data) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        <ErrorState message={describeError(deck.error ?? cards.error)} onRetry={() => { void deck.refetch(); void cards.refetch(); }} />
      </ScreenContainer>
    );
  }
  const record = deck.data;
  const shareUrl = record.share_token && record.visibility !== 'private' ? `${api.baseUrl}/shared/${record.share_token}` : '';

  async function changeVisibility(visibility: Visibility) {
    try {
      await writes.update.mutateAsync({ id: deckId, visibility });
      toast.show('Visibility saved.', 'success');
    } catch (error) { toast.show(describeError(error), 'error'); }
  }
  async function rename() {
    if (!newTitle.trim()) { setRenameError('Enter a deck title.'); return; }
    try {
      await writes.update.mutateAsync({ id: deckId, title: newTitle.trim() });
      setRenaming(false);
      toast.show('Deck renamed.', 'success');
    } catch (error) { setRenameError(describeError(error)); }
  }
  async function deleteDeck() {
    try {
      await writes.remove.mutateAsync(deckId);
      setConfirmDeck(false);
      toast.show('Deck deleted.', 'success');
      router.back();
    } catch (error) { setConfirmDeck(false); toast.show(describeError(error), 'error'); }
  }
  async function deleteCard(card: FlashCard) {
    try {
      await writes.removeCard.mutateAsync(card.id);
      toast.show('Flashcard deleted.', 'success');
    } catch (error) { toast.show(describeError(error), 'error'); }
    setConfirmCard(null);
  }
  async function bulkDelete() {
    try {
      const result = await writes.bulkDelete.mutateAsync(selected);
      toast.show(`Deleted ${plural(result.deleted, 'card')}.`, 'success');
      setSelected([]);
      if (result.deleted >= all.length) setSelecting(false);
    } catch (error) { toast.show(describeError(error), 'error'); }
    setConfirmBulk(false);
  }
  async function bulkMove(target: number) {
    setMoving(false);
    const title = allDecks.data?.find((item) => item.id === target)?.title ?? 'the deck';
    try {
      const result = await writes.bulkMove.mutateAsync({ ids: selected, target });
      toast.show(moveMessage(result, title), 'success');
      setSelected([]);
    } catch (error) { toast.show(describeError(error), 'error'); }
  }

  const latest = sessions.data;
  const classic = latest?.classic[0];
  const multiple = latest?.multiple[0];

  const header = (
    <View style={{ gap: spacing.md }}>
      <View style={{ gap: spacing.xs }}>
        <Text variant="title">{record.title}</Text>
        <Text tone="muted">{plural(record.card_count, 'card')} · {VISIBILITY[record.visibility as Visibility]?.label ?? record.visibility}</Text>
      </View>
      <Button label="Study" icon="play" disabled={!all.length} onPress={() => setStudying(true)} accessibilityHint="Choose Classic or Multiple-Choice" />
      {!all.length ? <Text variant="caption" tone="muted">Add your first card before starting a study session.</Text> : null}
      <View style={styles.actions}>
        <Button label="Add card" icon="add" variant="secondary" fullWidth={false} style={{ flexGrow: 1 }} disabled={full} onPress={() => router.push({ pathname: '/card-editor', params: { deckId: String(deckId) } })} />
        <Button label="Import" icon="cloud-upload-outline" variant="secondary" fullWidth={false} style={{ flexGrow: 1 }} disabled={full} onPress={() => router.push({ pathname: '/deck-import', params: { deckId: String(deckId) } })} />
      </View>
      {full ? <Notice tone="info" message="This deck has reached its 150-card limit." /> : null}

      <Card>
        <SelectField label="Visibility" value={record.visibility as Visibility} options={VISIBILITY_OPTIONS} disabled={busy} onChange={(value) => void changeVisibility(value)} />
        {shareUrl ? (
          <Button label="Share link" icon="share-outline" variant="outline" onPress={() => void Share.share({ message: shareUrl, url: shareUrl })} />
        ) : null}
        <View style={styles.actions}>
          <Button label="Rename" icon="create-outline" variant="outline" fullWidth={false} style={{ flexGrow: 1 }} disabled={busy} onPress={() => { setNewTitle(record.title); setRenameError(null); setRenaming(true); }} />
          <Button label="Delete deck" icon="trash-outline" variant="destructive" fullWidth={false} style={{ flexGrow: 1 }} disabled={busy} onPress={() => setConfirmDeck(true)} />
        </View>
      </Card>

      {classic || multiple ? (
        <Card>
          <SectionTitle title="Previous session" />
          {classic ? (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: classic.status === 'active' ? '/study/[id]' : '/summary/[id]', params: { id: classic.session_id } })} style={styles.session}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Classic · {CLASSIC_LABELS[classic.status]}</Text>
                <Text variant="caption" tone="muted">{plural(classic.total_reviews, 'review')} · {plural(classic.total_unique_cards, 'card')} studied · {durationText(classic.duration_seconds)}</Text>
              </View>
              <Text tone="primary" variant="label">{classic.status === 'active' ? 'Resume' : 'Summary'}</Text>
            </Pressable>
          ) : null}
          {multiple ? (
            <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/multiple-choice/[id]', params: { id: multiple.id } })} style={styles.session}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Multiple-Choice · {SESSION_LABELS[multiple.status]}</Text>
                <Text variant="caption" tone="muted">{multiple.answered} of {multiple.progress.ready} answered · {multiple.correct} correct</Text>
              </View>
              <Text tone="primary" variant="label">{multiple.status === 'completed' ? 'Summary' : ['active', 'preparing', 'failed'].includes(multiple.status) ? 'Open' : 'Details'}</Text>
            </Pressable>
          ) : null}
        </Card>
      ) : sessions.isError ? <Notice tone="info" message="Previous sessions could not be loaded." /> : null}

      {all.length ? (
        <View style={{ gap: spacing.sm }}>
          <SectionTitle title={`Cards (${all.length})`} action={
            <Button label={selecting ? 'Done' : 'Select'} variant="secondary" fullWidth={false} onPress={() => { setSelecting(!selecting); setSelected([]); }} />
          } />
          <TextInput label="Search cards" hideLabel value={query} onChangeText={(value) => { setQuery(value); setPage(1); }} placeholder="Search questions and answers…" autoCorrect={false} />
          <ChipRow>
            <Chip label="Newest first" selected={order === 'desc'} onPress={() => setOrder('desc')} />
            <Chip label="Oldest first" selected={order === 'asc'} onPress={() => setOrder('asc')} />
          </ChipRow>
          {selecting ? (
            <Card>
              <Text variant="bodyStrong" accessibilityLiveRegion="polite">{selected.length} selected</Text>
              <View style={styles.actions}>
                <Button label={selected.length ? 'Clear' : 'Select all'} variant="outline" fullWidth={false} style={{ flexGrow: 1 }} onPress={() => setSelected(selected.length ? [] : allEligible(matches))} />
                <Button label="Move" icon="arrow-redo-outline" variant="secondary" fullWidth={false} style={{ flexGrow: 1 }} disabled={!selected.length || writes.bulkMove.isPending} loading={writes.bulkMove.isPending} onPress={() => setMoving(true)} />
                <Button label="Delete" icon="trash-outline" variant="destructive" fullWidth={false} style={{ flexGrow: 1 }} disabled={!selected.length} onPress={() => setConfirmBulk(true)} />
              </View>
            </Card>
          ) : null}
          <Text variant="caption" tone="muted">{matches.length === all.length ? plural(all.length, 'card') : `${matches.length} of ${all.length} cards match`}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.screen}>
      <Stack.Screen options={{ title: record.title }} />
      <FlatList
        data={shown}
        keyExtractor={(card) => String(card.id)}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={cards.isRefetching} onRefresh={() => { void deck.refetch(); void cards.refetch(); void sessions.refetch(); }} tintColor={colors.primary} colors={[colors.primary]} />}
        ListHeaderComponent={header}
        ListEmptyComponent={all.length ? (
          <EmptyState icon="search-outline" title="No cards match your search." actionLabel="Clear search" onAction={() => setQuery('')} />
        ) : (
          <EmptyState title="No cards yet" message="Add a question and answer, or import cards from JSON." actionLabel="Add your first card" onAction={() => router.push({ pathname: '/card-editor', params: { deckId: String(deckId) } })} />
        )}
        renderItem={({ item }) => {
          const isSelected = selected.includes(item.id);
          const open = expanded === item.id;
          return (
            <Pressable
              accessibilityRole={selecting ? 'checkbox' : 'button'}
              accessibilityState={selecting ? { checked: isSelected } : { expanded: open }}
              accessibilityLabel={`Card ${numberOf(item)}: ${item.front}`}
              accessibilityHint={selecting ? 'Selects this card' : 'Shows the answer'}
              onPress={() => selecting ? setSelected(toggled(selected, item.id)) : setExpanded(open ? null : item.id)}
              style={[styles.card, isSelected && { borderColor: colors.primary, backgroundColor: colors.lavender }]}
            >
              <View style={styles.cardTop}>
                {selecting ? <Icon name={isSelected ? 'checkbox' : 'square-outline'} color={colors.primary} /> : null}
                <Badge label={`#${numberOf(item)}`} tone="neutral" />
                {item.front_image || item.back_image ? <Icon name="image-outline" size={18} color={colors.muted} /> : null}
                <View style={{ flex: 1 }} />
                {!selecting ? (
                  <>
                    <IconButton icon="create-outline" label={`Edit card ${numberOf(item)}`} onPress={() => router.push({ pathname: '/card-editor', params: { deckId: String(deckId), cardId: String(item.id) } })} />
                    <IconButton icon="trash-outline" tone="danger" label={`Delete card ${numberOf(item)}`} onPress={() => setConfirmCard(item)} />
                  </>
                ) : null}
              </View>
              <Text variant="caption" tone="muted">Question</Text>
              <CardContent text={item.front} image={open ? item.front_image : null} />
              {open ? (
                <>
                  <View style={styles.divider} />
                  <Text variant="caption" tone="muted">Answer</Text>
                  <CardContent text={item.back} image={item.back_image} />
                </>
              ) : null}
            </Pressable>
          );
        }}
        ListFooterComponent={pageCount > 1 ? (
          <View style={styles.pager}>
            <Button label="Previous" variant="outline" fullWidth={false} disabled={currentPage <= 1} onPress={() => setPage(currentPage - 1)} />
            <Text tone="muted">Page {currentPage} of {pageCount}</Text>
            <Button label="Next" variant="outline" fullWidth={false} disabled={currentPage >= pageCount} onPress={() => setPage(currentPage + 1)} />
          </View>
        ) : undefined}
      />

      <StudyOptionsSheet deckId={deckId} visible={studying} onClose={() => setStudying(false)} />
      <BottomSheet visible={renaming} onClose={() => !writes.update.isPending && setRenaming(false)} title="Rename deck">
        <TextInput label="Deck title" value={newTitle} onChangeText={setNewTitle} maxLength={DECK_TITLE_LIMIT} autoFocus error={renameError ?? undefined} onSubmitEditing={() => void rename()} />
        <Button label="Save" loading={writes.update.isPending} onPress={() => void rename()} />
        <Button label="Cancel" variant="outline" onPress={() => setRenaming(false)} />
      </BottomSheet>
      <ConfirmDialog visible={confirmDeck} destructive loading={writes.remove.isPending} title={`Delete “${record.title}”?`}
        message="This permanently removes its cards and study history." confirmLabel="Delete deck"
        onConfirm={() => void deleteDeck()} onCancel={() => setConfirmDeck(false)} />
      <ConfirmDialog visible={confirmCard !== null} destructive loading={writes.removeCard.isPending} title="Delete this flashcard?"
        message="Existing study sessions keep their saved copy." confirmLabel="Delete"
        onConfirm={() => confirmCard && void deleteCard(confirmCard)} onCancel={() => setConfirmCard(null)} />
      <ConfirmDialog visible={confirmBulk} destructive loading={writes.bulkDelete.isPending} title={`Delete ${plural(selected.length, 'card')}?`}
        message="This cannot be undone. Existing study sessions keep their saved copies." confirmLabel="Delete"
        onConfirm={() => void bulkDelete()} onCancel={() => setConfirmBulk(false)} />
      <OptionSheet
        visible={moving}
        title="Move to deck"
        options={(allDecks.data ?? []).filter((item) => item.id !== deckId).map((item) => ({ value: String(item.id), label: `${item.title} (${plural(item.card_count, 'card')})` }))}
        onSelect={(value) => void bulkMove(Number(value))}
        onClose={() => setMoving(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  list: { padding: spacing.lg, gap: spacing.md, flexGrow: 1 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  session: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, paddingVertical: spacing.xs },
  card: { backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: 1, borderColor: colors.line, padding: spacing.md, gap: spacing.xs },
  cardTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginBottom: -spacing.xs },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.xs },
  pager: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, paddingVertical: spacing.sm },
});
