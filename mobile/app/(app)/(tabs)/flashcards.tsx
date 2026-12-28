import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import {
  BottomSheet, Button, Card, DeckThumb, DeckTile, EmptyState, ErrorState, Fab, IconButton, Notice, OptionSheet, PageHeader,
  ScreenContainer, SegmentedControl, SelectField, SkeletonList, Text, TextInput, useToast,
} from '../../../src/components';
import { useDecks } from '../../../src/features/decks/api';
import { useDeckWrites } from '../../../src/features/flashcards/api';
import {
  DECK_SORTS, DECK_TITLE_LIMIT, MAX_DECKS, VISIBILITY, matchesDeck, plural, sortDecks, type DeckSort, type Visibility,
} from '../../../src/features/flashcards/logic';
import { shareTokenFrom, useCommunityDecks } from '../../../src/features/social/api';
import { StudyOptionsSheet } from '../../../src/features/study/StudyOptionsSheet';
import { colors, spacing } from '../../../src/theme';
import type { Deck } from '../../../src/api/types';

type Tab = 'mine' | 'public';
const VISIBILITY_OPTIONS = (Object.keys(VISIBILITY) as Visibility[]).map((value) => ({ value, label: `${VISIBILITY[value].label} — ${VISIBILITY[value].hint}` }));
const visibilityLabel = (value: string) => VISIBILITY[value as Visibility]?.label ?? value;

/**
 * Decks: your decks and public decks under one tab. Search and sort sit behind header icons; creating a
 * deck is the floating button. `?tab=public` opens Public Decks (Home's "Explore all").
 */
export default function Decks() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(params.tab === 'public' ? 'public' : 'mine');
  useEffect(() => { if (params.tab === 'public' || params.tab === 'mine') setTab(params.tab); }, [params.tab]);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [sort, setSort] = useState<DeckSort>('new');
  const [sorting, setSorting] = useState(false);

  const decks = useDecks();
  const community = useCommunityDecks(applied, tab === 'public');

  function switchTab(next: Tab) {
    setTab(next);
    // Keep the route param in step with the visible tab, so a later "Explore all" (?tab=public) re-applies.
    router.setParams({ tab: next });
    setQuery('');
    setApplied('');
  }
  function toggleSearch() {
    if (searching) { setQuery(''); setApplied(''); }
    setSearching(!searching);
  }
  const refreshing = tab === 'mine' ? decks.isRefetching : community.isRefetching;
  const refresh = () => void (tab === 'mine' ? decks.refetch() : community.refetch());

  return (
    <View style={styles.screen}>
      <ScreenContainer edges={['top', 'left', 'right']} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}>
        <PageHeader title="Decks" actions={(
          <>
            <IconButton outlined icon={searching ? 'close' : 'search-outline'} label={searching ? 'Close search' : 'Search decks'} onPress={toggleSearch} />
            {tab === 'mine' ? <IconButton outlined icon="swap-vertical" label={`Sort decks, ${DECK_SORTS.find((item) => item.value === sort)?.label}`} onPress={() => setSorting(true)} /> : null}
          </>
        )} />
        <SegmentedControl label="Decks" value={tab} onChange={switchTab} options={[{ value: 'mine', label: 'My Decks' }, { value: 'public', label: 'Public Decks' }]} />
        {searching ? (
          <TextInput label={tab === 'mine' ? 'Search your decks' : 'Search public decks'} hideLabel value={query} autoFocus autoCorrect={false} returnKeyType="search"
            maxLength={120} placeholder={tab === 'mine' ? 'Search your decks…' : 'Search public decks…'} clearButtonMode="while-editing"
            onChangeText={setQuery} onSubmitEditing={() => setApplied(query.trim())} />
        ) : null}
        {tab === 'mine' ? <MyDecks decks={decks} query={query} sort={sort} onClearSearch={() => setQuery('')} /> : <PublicDecks community={community} applied={applied} onClearSearch={() => { setQuery(''); setApplied(''); }} />}
      </ScreenContainer>
      {tab === 'mine' ? <CreateDeck count={decks.data?.length ?? 0} ready={!!decks.data} /> : null}
      <OptionSheet visible={sorting} title="Sort decks" options={DECK_SORTS} value={sort} onSelect={(value) => { setSort(value); setSorting(false); }} onClose={() => setSorting(false)} />
    </View>
  );
}

function MyDecks({ decks, query, sort, onClearSearch }: { decks: ReturnType<typeof useDecks>; query: string; sort: DeckSort; onClearSearch: () => void }) {
  const router = useRouter();
  const [menu, setMenu] = useState<Deck | null>(null);
  const [studying, setStudying] = useState<Deck | null>(null);
  const all = decks.data ?? [];
  const shown = useMemo(() => sortDecks(all, sort).filter((deck) => matchesDeck(deck, query)), [all, sort, query]);
  const open = (deck: Deck) => router.push({ pathname: '/deck/[id]', params: { id: String(deck.id) } });

  if (decks.isPending) return <SkeletonList rows={5} label="Loading decks" />;
  if (decks.isError && !decks.data) return <ErrorState message={describeError(decks.error)} onRetry={() => void decks.refetch()} retrying={decks.isRefetching} />;

  return (
    <>
      {all.length >= MAX_DECKS ? <Notice tone="info" message="This account has reached its deck limit." /> : null}
      {decks.isError ? <Notice message={describeError(decks.error)} /> : null}
      {shown.length ? (
        <Card padded={false}>
          {shown.map((deck, index) => (
            <View key={deck.id} style={[styles.deckRow, index > 0 && styles.divider]}>
              <Pressable accessibilityRole="button" accessibilityLabel={`${deck.title}, ${plural(deck.card_count, 'card')}, ${visibilityLabel(deck.visibility)}`}
                onPress={() => open(deck)} android_ripple={{ color: colors.line }} style={({ pressed }) => [styles.deckMain, pressed && { opacity: 0.7 }]}>
                <DeckThumb colorKey={deck.share_token ?? deck.id} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={2}>{deck.title}</Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>{plural(deck.card_count, 'card')} · {visibilityLabel(deck.visibility)}</Text>
                </View>
              </Pressable>
              <IconButton icon="ellipsis-horizontal" label={`More for ${deck.title}`} onPress={() => setMenu(deck)} />
            </View>
          ))}
        </Card>
      ) : all.length ? (
        <EmptyState title="No decks match your search." icon="search-outline" actionLabel="Clear search" onAction={onClearSearch} />
      ) : (
        <EmptyState title="Something worth remembering?" message="Create your first deck with the + button." />
      )}
      {/* Room for the floating button, so it never covers the last deck. */}
      <View style={{ height: 64 }} />
      <BottomSheet visible={menu !== null} onClose={() => setMenu(null)} title={menu?.title}>
        {menu ? (
          <>
            <Button label="Open deck" icon="albums-outline" variant="secondary" onPress={() => { setMenu(null); open(menu); }} />
            <Button label="Study" icon="play" disabled={!menu.card_count} onPress={() => { setStudying(menu); setMenu(null); }} />
          </>
        ) : null}
      </BottomSheet>
      <StudyOptionsSheet deckId={studying?.id} visible={studying !== null} onClose={() => setStudying(null)} />
    </>
  );
}

function PublicDecks({ community, applied, onClearSearch }: { community: ReturnType<typeof useCommunityDecks>; applied: string; onClearSearch: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [link, setLink] = useState('');
  function openLink() {
    const token = shareTokenFrom(link);
    if (!token) { toast.show('Paste a Queezo shared-deck link.', 'error'); return; }
    setLink('');
    router.push({ pathname: '/shared/[token]', params: { token } });
  }
  const items = community.data ?? [];
  const rows: (typeof items)[] = [];
  for (let index = 0; index < items.length; index += 2) rows.push(items.slice(index, index + 2));
  return (
    <>
      {community.isError && community.data ? <Notice message={describeError(community.error)} /> : null}
      {community.isPending ? <SkeletonList rows={4} label="Loading public decks" /> : community.isError && !community.data ? (
        <ErrorState message={describeError(community.error)} onRetry={() => void community.refetch()} retrying={community.isRefetching} />
      ) : items.length ? (
        <View style={{ gap: 10 }} accessibilityLabel={applied ? `Public decks matching ${applied}` : 'Newest public decks'}>
          {rows.map((row) => (
            <View key={row[0].share_token} style={styles.grid}>
              {row.map((deck) => (
                <DeckTile key={deck.share_token} title={deck.title} subtitle={plural(deck.card_count, 'flashcard')} colorKey={deck.share_token}
                  onPress={() => router.push({ pathname: '/shared/[token]', params: { token: deck.share_token } })} />
              ))}
              {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
            </View>
          ))}
        </View>
      ) : (
        <EmptyState title={applied ? `No public decks match “${applied}”.` : 'No public decks yet.'} actionLabel={applied ? 'Clear search' : undefined} onAction={applied ? onClearSearch : undefined} />
      )}
      <Card>
        <TextInput label="Open a shared link" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} placeholder="https://…/shared/…"
          returnKeyType="go" onSubmitEditing={openLink} />
        <Button label="Open" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} disabled={!link.trim()} onPress={openLink} />
      </Card>
    </>
  );
}

function CreateDeck({ count, ready }: { count: number; ready: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const { create } = useDeckWrites();
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [visibility, setVisibility] = useState<Visibility>('private');
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    if (create.isPending) return;
    if (!title.trim()) { setError('Enter a deck title.'); return; }
    setError(null);
    try {
      const deck = await create.mutateAsync({ title: title.trim(), visibility });
      setCreating(false);
      setTitle('');
      setVisibility('private');
      toast.show('Deck created.', 'success');
      router.push({ pathname: '/deck/[id]', params: { id: String(deck.id) } });
    } catch (caught) {
      setError(describeError(caught));
    }
  }

  return (
    <>
      {ready ? <Fab label={count >= MAX_DECKS ? 'Create deck, deck limit reached' : 'Create deck'} disabled={count >= MAX_DECKS} onPress={() => { setError(null); setCreating(true); }} /> : null}
      <BottomSheet visible={creating} onClose={() => !create.isPending && setCreating(false)} title="Create a deck">
        <TextInput label="Deck title" value={title} onChangeText={setTitle} maxLength={DECK_TITLE_LIMIT} autoFocus returnKeyType="done" onSubmitEditing={() => void submit()} error={error ?? undefined} />
        <SelectField label="Visibility" value={visibility} options={VISIBILITY_OPTIONS} onChange={setVisibility} />
        <Button label="Create Deck" loading={create.isPending} onPress={() => void submit()} />
        <Button label="Cancel" variant="secondary" disabled={create.isPending} onPress={() => setCreating(false)} />
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  deckRow: { flexDirection: 'row', alignItems: 'center', paddingRight: 8 },
  deckMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingLeft: spacing.md, paddingRight: 4, paddingVertical: 10, minHeight: 64 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  grid: { flexDirection: 'row', gap: 10 },
});
