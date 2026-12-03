import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import {
  Avatar, Button, Card, Chip, ChipRow, EmptyState, ErrorState, ListItem, ScreenContainer, SectionTitle, SkeletonList, Text, TextInput,
} from '../../src/components';
import { plural } from '../../src/features/flashcards/logic';
import {
  MAX_QUERY, SEARCH_TABS, appPath, clearRecents, normalizeQuery, readRecents, recentRequestPath, searchRequestPath,
  type SearchItem, type SearchResult, type SearchTab,
} from '../../src/features/search/logic';
import { spacing } from '../../src/theme';

/** Global search (website: top-bar search and /search): public decks, my decks, people, and recent visits. */
export default function Search() {
  const router = useRouter();
  const { api, userId, signedIn } = useApi();
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SearchTab>('all');
  const [page, setPage] = useState(1);
  const [refs, setRefs] = useState<string[] | null>(null);

  useEffect(() => { void readRecents(userId).then(setRefs); }, [userId]);
  const results = useQuery({
    queryKey: ['profile', userId, 'search-all', query, tab, page],
    queryFn: ({ signal }) => api.get<SearchResult>(searchRequestPath(query, tab, page), { signal }),
    enabled: signedIn && Boolean(query),
  });
  const recents = useQuery({
    queryKey: ['profile', userId, 'recent', refs],
    queryFn: ({ signal }) => api.get<{ items: SearchItem[] }>(recentRequestPath(refs ?? []), { signal }),
    enabled: signedIn && !query && Boolean(refs?.length),
  });

  const open = (item: SearchItem) => { const path = appPath(item.path); if (path) router.push(path as never); };
  const row = (item: SearchItem) => item.kind === 'user' ? (
    <ListItem key={item.ref} title={item.display_name ?? ''} subtitle={`@${item.username}`} onPress={() => open(item)}
      trailing={<Avatar baseUrl={api.baseUrl} avatar={item.avatar} size={36} />} />
  ) : (
    <ListItem key={item.ref} leadingIcon={item.scope === 'mine' ? 'albums-outline' : 'globe-outline'} title={item.title ?? ''} onPress={() => open(item)}
      subtitle={`${plural(item.card_count ?? 0, 'card')}${item.owner ? ` · by ${item.owner.display_name}` : ''}${item.scope === 'mine' ? ` · ${item.visibility}` : ''}`} />
  );
  const section = (title: string, data: { items: SearchItem[]; has_more: boolean }, more: SearchTab) => (
    data.items.length ? (
      <View key={title} style={{ gap: spacing.sm }}>
        <SectionTitle title={title} action={tab === 'all' && data.has_more ? <Button label="More" variant="secondary" fullWidth={false} onPress={() => { setTab(more); setPage(1); }} /> : undefined} />
        <Card padded={false}>{data.items.map(row)}</Card>
      </View>
    ) : null
  );

  const data = results.data;
  const empty = data && !data.public_decks.items.length && !data.my_decks.items.length && !data.users.items.length;
  const hasMore = data && tab !== 'all' && (data.public_decks.has_more || data.my_decks.has_more || data.users.has_more);

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <TextInput label="Search Queezo" value={input} onChangeText={setInput} maxLength={MAX_QUERY} autoCapitalize="none" autoCorrect={false}
        returnKeyType="search" placeholder="Decks, people…" onSubmitEditing={() => { setQuery(normalizeQuery(input)); setPage(1); }} />
      <ChipRow>{SEARCH_TABS.map((item) => <Chip key={item.value} label={item.label} selected={tab === item.value} onPress={() => { setTab(item.value); setPage(1); }} />)}</ChipRow>
      {!query ? (
        <>
          <SectionTitle title="Recently visited" action={refs?.length ? <Button label="Clear" variant="outline" fullWidth={false} onPress={() => { void clearRecents(userId); setRefs([]); }} /> : undefined} />
          {!refs?.length ? <Text tone="muted">Decks and profiles you open appear here.</Text> : recents.isPending ? <SkeletonList rows={2} label="Loading recent visits" />
            : recents.data?.items.length ? <Card padded={false}>{recents.data.items.map(row)}</Card> : <Text tone="muted">Nothing to show.</Text>}
        </>
      ) : results.isPending ? <SkeletonList rows={4} label="Searching" /> : results.isError ? (
        <ErrorState message={describeError(results.error)} onRetry={() => void results.refetch()} />
      ) : empty ? <EmptyState icon="search-outline" title={`Nothing matches “${query}”.`} message="Try another word." /> : (
        <>
          {section('My Decks', data!.my_decks, 'mine')}
          {section('Public Decks', data!.public_decks, 'public')}
          {section('Users', data!.users, 'users')}
          {tab !== 'all' && (page > 1 || hasMore) ? (
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Button label="Previous" variant="outline" fullWidth={false} disabled={page === 1} onPress={() => setPage(page - 1)} />
              <Text tone="muted">Page {page}</Text>
              <Button label="Next" variant="outline" fullWidth={false} disabled={!hasMore} onPress={() => setPage(page + 1)} />
            </View>
          ) : null}
        </>
      )}
    </ScreenContainer>
  );
}
