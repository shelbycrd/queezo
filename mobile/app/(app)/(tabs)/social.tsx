import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { useApi } from '../../../src/api/hooks';
import {
  Avatar, Badge, BottomSheet, Button, Card, ConfirmDialog, EmptyState, ErrorState, ListItem, Notice, ScreenContainer,
  SectionTitle, SegmentedControl, SkeletonList, Text, TextInput, useToast,
} from '../../../src/components';
import { plural } from '../../../src/features/flashcards/logic';
import { roomReference } from '../../../src/features/rooms/logic';
import {
  shareTokenFrom, sortFriends, useCommunityDecks, useFriends, usePeopleSearch, useSocialWrites, usernameFrom, type Friend,
} from '../../../src/features/social/api';
import { useSocial } from '../../../src/features/social/SocialProvider';
import { colors, radius, spacing } from '../../../src/theme';

type Section = 'friends' | 'community' | 'people' | 'rooms';

export default function Social() {
  const { incomingRequests, overview } = useSocial();
  const [section, setSection] = useState<Section>('friends');
  const invites = overview?.invites.length ?? 0;
  return (
    <ScreenContainer edges={['left', 'right']}>
      <SegmentedControl label="Social section" value={section} onChange={setSection} options={[
        { value: 'friends', label: incomingRequests ? `Friends (${incomingRequests})` : 'Friends' },
        { value: 'rooms', label: invites ? `Rooms (${invites})` : 'Rooms' },
        { value: 'community', label: 'Decks' },
        { value: 'people', label: 'People' },
      ]} />
      {section === 'friends' ? <FriendsSection /> : section === 'community' ? <CommunitySection /> : section === 'people' ? <PeopleSection /> : <RoomsSection />}
    </ScreenContainer>
  );
}

function FriendsSection() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const friends = useFriends();
  const writes = useSocialWrites();
  const [username, setUsername] = useState('');
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Friend | null>(null);
  const [removing, setRemoving] = useState<Friend | null>(null);
  const shown = useMemo(() => {
    const term = filter.trim().toLocaleLowerCase();
    return sortFriends(friends.data?.friends ?? []).filter((friend) => !term || [friend.username, friend.display_name].some((value) => value?.toLocaleLowerCase().includes(term)));
  }, [friends.data, filter]);

  async function send() {
    const name = usernameFrom(username) ?? username.trim();
    if (!name) return;
    try {
      await writes.requestFriend.mutateAsync(name);
      setUsername('');
      toast.show('Friend request sent.', 'success');
    } catch (error) { toast.show(describeError(error), 'error'); }
  }
  async function respond(from: string, decision: 'accept' | 'decline') {
    try { await writes.respondFriend.mutateAsync({ username: from, decision }); } catch (error) { toast.show(describeError(error), 'error'); }
  }
  async function studyTogether(friend: Friend) {
    setSelected(null);
    try {
      const room = await writes.inviteToRoom.mutateAsync(friend.username);
      router.push({ pathname: '/room/[id]', params: { id: room.id } });
    } catch (error) { toast.show(describeError(error), 'error'); }
  }
  async function remove() {
    if (!removing) return;
    try { await writes.unfriend.mutateAsync(removing.username); toast.show('Friend removed.', 'success'); }
    catch (error) { toast.show(describeError(error), 'error'); }
    setRemoving(null);
  }

  if (friends.isPending) return <SkeletonList rows={4} label="Loading friends" />;
  if (friends.isError) return <ErrorState message={describeError(friends.error)} onRetry={() => void friends.refetch()} />;
  const { incoming, outgoing } = friends.data;

  return (
    <View style={{ gap: spacing.md }}>
      <Card>
        <View style={styles.inline}>
          <View style={{ flex: 1 }}>
            <TextInput label="Add a friend by username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false}
              placeholder="username" returnKeyType="send" onSubmitEditing={() => void send()} />
          </View>
          <Button label="Send request" fullWidth={false} loading={writes.requestFriend.isPending} disabled={!username.trim()} onPress={() => void send()} />
        </View>
      </Card>
      {incoming.length ? (
        <Card>
          <SectionTitle title={`Requests (${incoming.length})`} />
          {incoming.map((person) => (
            <View key={person.username} style={[styles.row, { flexWrap: 'wrap' }]}>
              <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 120 }}>
                <Text variant="bodyStrong" numberOfLines={1}>{person.display_name}</Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>@{person.username}</Text>
              </View>
              <View style={styles.row}>
                <Button label="Accept" size="small" fullWidth={false} disabled={writes.respondFriend.isPending} onPress={() => void respond(person.username, 'accept')} />
                <Button label="Decline" variant="secondary" size="small" fullWidth={false} disabled={writes.respondFriend.isPending} onPress={() => void respond(person.username, 'decline')} />
              </View>
            </View>
          ))}
        </Card>
      ) : null}
      {outgoing.length ? (
        <Card>
          <SectionTitle title="Sent requests" />
          {outgoing.map((person) => <Text key={person.username} variant="caption" tone="muted">{person.display_name} (@{person.username}) · Pending</Text>)}
        </Card>
      ) : null}
      <SectionTitle title={`Friends (${friends.data.friends.length})`} />
      {friends.data.friends.length > 4 ? <TextInput label="Search friends" hideLabel value={filter} onChangeText={setFilter} autoCorrect={false} /> : null}
      {shown.length ? (
        <Card padded={false}>
          {shown.map((friend) => (
            <ListItem key={friend.username} title={friend.display_name} subtitle={`@${friend.username} · ${friend.online ? 'Online' : 'Offline'}`}
              trailing={<View style={styles.avatarWrap}><Avatar baseUrl={api.baseUrl} avatar={friend.avatar} size={36} />
                <View style={[styles.dot, { backgroundColor: friend.online ? colors.successText : colors.lineStrong }]} /></View>}
              onPress={() => setSelected(friend)} accessibilityHint="Shows actions for this friend" />
          ))}
        </Card>
      ) : <EmptyState icon="people-outline" title={filter ? 'No friends match.' : 'No friends yet.'} message="Send a request by username, or find people in the People section." />}
      <BottomSheet visible={selected !== null} onClose={() => setSelected(null)} title={selected?.display_name}>
        {selected ? (
          <>
            <Button label="View profile" icon="person-outline" variant="secondary" onPress={() => { setSelected(null); router.push({ pathname: '/user/[username]', params: { username: selected.username } }); }} />
            <Button label="Invite to a study room" icon="people-outline" loading={writes.inviteToRoom.isPending} onPress={() => void studyTogether(selected)} />
            <Button label="Remove friend" variant="destructive" onPress={() => { setRemoving(selected); setSelected(null); }} />
          </>
        ) : null}
      </BottomSheet>
      <ConfirmDialog visible={removing !== null} destructive loading={writes.unfriend.isPending} title={`Remove ${removing?.display_name ?? ''}?`}
        message="You can send a new friend request later." confirmLabel="Remove friend" onConfirm={() => void remove()} onCancel={() => setRemoving(null)} />
    </View>
  );
}

function CommunitySection() {
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const [link, setLink] = useState('');
  const decks = useCommunityDecks(applied);
  function openLink() {
    const token = shareTokenFrom(link);
    if (!token) { toast.show('Paste a Queezo shared-deck link.', 'error'); return; }
    setLink('');
    router.push({ pathname: '/shared/[token]', params: { token } });
  }
  return (
    <View style={{ gap: spacing.md }}>
      <TextInput label="Search public decks" hideLabel value={query} onChangeText={setQuery} returnKeyType="search" placeholder="Search public decks…"
        onSubmitEditing={() => setApplied(query.trim())} maxLength={120} />
      <View style={styles.row}>
        <Button label="Search" size="small" fullWidth={false} onPress={() => setApplied(query.trim())} />
        {applied ? <Button label="Clear" variant="secondary" size="small" fullWidth={false} onPress={() => { setQuery(''); setApplied(''); }} /> : null}
      </View>
      <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{applied ? `Public decks matching “${applied}”` : 'Newest public decks'}</Text>
      {decks.isPending ? <SkeletonList rows={4} label="Loading public decks" /> : decks.isError ? (
        <ErrorState message={describeError(decks.error)} onRetry={() => void decks.refetch()} />
      ) : decks.data.length ? (
        <Card padded={false}>
          {decks.data.map((deck) => (
            <ListItem key={deck.share_token} leadingIcon="globe-outline" title={deck.title} subtitle={plural(deck.card_count, 'card')}
              onPress={() => router.push({ pathname: '/shared/[token]', params: { token: deck.share_token } })} />
          ))}
        </Card>
      ) : <EmptyState title={applied ? `No public decks match “${applied}”.` : 'No public decks yet.'} message={applied ? 'Try a different title.' : 'Make one of your decks public to share it here.'} />}
      <Card>
        <TextInput label="Open a shared link" value={link} onChangeText={setLink} autoCapitalize="none" autoCorrect={false} placeholder="https://…/shared/…" />
        <Button label="Open" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} disabled={!link.trim()} onPress={openLink} />
      </Card>
    </View>
  );
}

function PeopleSection() {
  const router = useRouter();
  const { api } = useApi();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const people = usePeopleSearch(applied);
  const open = (username: string) => router.push({ pathname: '/user/[username]', params: { username } });
  return (
    <View style={{ gap: spacing.md }}>
      <TextInput label="Find people" value={query} onChangeText={setQuery} autoCapitalize="none" autoCorrect={false} maxLength={80}
        returnKeyType="search" placeholder="Name, username or profile link" onSubmitEditing={() => {
          const name = usernameFrom(query);
          if (query.includes('/u/') && name) open(name); else setApplied(query.trim());
        }} />
      <Text variant="caption" tone="muted">Only public profiles appear in search. Unlisted profiles open from their link.</Text>
      {people.isPending ? <SkeletonList rows={3} label="Searching people" /> : people.isError ? (
        <ErrorState message={describeError(people.error)} onRetry={() => void people.refetch()} />
      ) : people.data.length ? (
        <Card padded={false}>
          {people.data.map((person) => (
            <ListItem key={person.username} title={person.display_name} subtitle={`@${person.username}`}
              trailing={<Avatar baseUrl={api.baseUrl} avatar={person.avatar} size={40} />} onPress={() => open(person.username)} />
          ))}
        </Card>
      ) : <EmptyState icon="search-outline" title="No public profiles match." />}
    </View>
  );
}

function RoomsSection() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const { overview, liveStatus, refreshRooms } = useSocial();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  async function respond(roomId: string, accept: boolean) {
    setBusy(roomId);
    try {
      await api.post(`/api/rooms/${roomId}/invitation`, { accept });
      await refreshRooms();
      if (accept) router.push({ pathname: '/room/[id]', params: { id: roomId } });
    } catch (error) { toast.show(describeError(error), 'error'); await refreshRooms(); }
    finally { setBusy(null); }
  }
  async function join() {
    const reference = roomReference(code);
    if (!reference) { toast.show('Enter an 8-character room code or a room link.', 'error'); return; }
    setBusy('code');
    try {
      const room = await api.get<{ id: string; code: string }>(`/api/rooms/resolve/${reference}`);
      setCode('');
      router.push({ pathname: '/room/[id]', params: { id: room.id } });
    } catch (error) { toast.show(describeError(error), 'error'); }
    finally { setBusy(null); }
  }

  return (
    <View style={{ gap: spacing.md }}>
      <Text variant="caption" tone="muted">
        {liveStatus === 'live' ? 'Invitations update live.' : 'Checking for invitations every 30 seconds.'} Start a room from a friend’s menu.
      </Text>
      <SectionTitle title="Invitations" action={<Button label="Refresh" variant="secondary" size="small" fullWidth={false} loading={refreshing}
        onPress={() => { setRefreshing(true); void refreshRooms().finally(() => setRefreshing(false)); }} />} />
      {!overview ? <SkeletonList rows={2} label="Loading rooms" /> : overview.invites.length ? overview.invites.map((invite) => (
        <Card key={invite.room_id}>
          <Text variant="bodyStrong">{invite.sender.display_name} invited you to study</Text>
          <Text variant="caption" tone="muted">Room {invite.code} · {new Date(invite.sent_at).toLocaleString()}</Text>
          <View style={styles.row}>
            <Button label="Join" size="small" fullWidth={false} loading={busy === invite.room_id} disabled={!!busy} onPress={() => void respond(invite.room_id, true)} />
            <Button label="Decline" variant="secondary" size="small" fullWidth={false} disabled={!!busy} onPress={() => void respond(invite.room_id, false)} />
          </View>
        </Card>
      )) : <Text variant="caption" tone="muted">No invitations right now.</Text>}
      <SectionTitle title="Your rooms" />
      {overview?.rooms.length ? (
        <Card padded={false}>
          {overview.rooms.map((room) => (
            <ListItem key={room.id} leadingIcon="people-outline" title={`Room ${room.code}`} subtitle={room.phase === 'lobby' ? 'In the lobby' : room.phase === 'results' ? 'Showing results' : 'Session in progress'}
              trailing={<Badge label={room.phase} tone="neutral" />} onPress={() => router.push({ pathname: '/room/[id]', params: { id: room.id } })} />
          ))}
        </Card>
      ) : <Text variant="caption" tone="muted">You are not in any open room.</Text>}
      <Card>
        <TextInput label="Rejoin with a room code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={80}
          placeholder="e.g. 3FA9C21B" hint="Codes only work for rooms you are already a member of." />
        <Button label="Open room" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} loading={busy === 'code'} disabled={!code.trim() || !!busy} onPress={() => void join()} />
      </Card>
      <Notice tone="info" message={overview && !overview.rooms.length && !overview.invites.length ? 'Rooms hold up to 6 people. The host picks a deck; everyone answers together.' : null} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inline: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  avatarWrap: { width: 36, height: 36 },
  dot: { position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.surface },
});

