import { useRouter } from 'expo-router';
import { useState } from 'react';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import { Avatar, Card, EmptyState, ErrorState, ListItem, ScreenContainer, SkeletonList, TextInput } from '../../src/components';
import { usePeopleSearch, usernameFrom } from '../../src/features/social/api';

/** People discovery (the website's FriendsView search): public profiles by name, or a profile link. */
export default function FindFriends() {
  const router = useRouter();
  const { api } = useApi();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const people = usePeopleSearch(applied);
  const open = (username: string) => router.push({ pathname: '/user/[username]', params: { username } });
  return (
    <ScreenContainer edges={['left', 'right', 'bottom']}>
      <TextInput label="Find people" hideLabel value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} maxLength={80} autoFocus
        returnKeyType="search" placeholder="Name, username or profile link" hint="Only public profiles appear in search." onSubmitEditing={() => {
          const name = usernameFrom(query);
          if (query.includes('/u/') && name) open(name); else setApplied(query.trim());
        }} />
      {people.isPending ? <SkeletonList rows={3} label="Searching people" /> : people.isError ? (
        <ErrorState message={describeError(people.error)} onRetry={() => void people.refetch()} />
      ) : people.data.length ? (
        <Card padded={false}>
          {people.data.map((person) => (
            <ListItem key={person.username} leading={<Avatar baseUrl={api.baseUrl} avatar={person.avatar} size={36} />} title={person.display_name} subtitle={`@${person.username}`}
              onPress={() => open(person.username)} />
          ))}
        </Card>
      ) : applied ? <EmptyState icon="search-outline" title="No public profiles match." /> : null}
    </ScreenContainer>
  );
}
