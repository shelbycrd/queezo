import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, StyleSheet, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { useApi } from '../../../src/api/hooks';
import {
  Avatar, BottomSheet, Button, Card, ConfirmDialog, EmptyState, ErrorState, Icon, IconButton, PageHeader, ScreenContainer,
  SectionTitle, SkeletonList, Text, TextInput, useToast,
} from '../../../src/components';
import { sortFriends, useFriends, useSocialWrites, usernameFrom, type Friend } from '../../../src/features/social/api';
import { useSocial } from '../../../src/features/social/SocialProvider';
import { colors, fonts, radius, spacing } from '../../../src/theme';

/**
 * Social: friends first (online first), with requests, adding friends and people search behind compact
 * actions, and an entry point to Study Rooms. Public decks live on the Decks tab.
 */
export default function Social() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const { overview } = useSocial();
  const friends = useFriends();
  const writes = useSocialWrites();
  const [adding, setAdding] = useState(false);
  const [username, setUsername] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [showRequests, setShowRequests] = useState(false);
  const [searching, setSearching] = useState(false);
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState<Friend | null>(null);
  const [removing, setRemoving] = useState<Friend | null>(null);

  const list = friends.data?.friends ?? [];
  const incoming = friends.data?.incoming ?? [];
  const outgoing = friends.data?.outgoing ?? [];
  const shown = useMemo(() => {
    const term = filter.trim().toLocaleLowerCase();
    return sortFriends(list).filter((friend) => !term || [friend.username, friend.display_name].some((value) => value?.toLocaleLowerCase().includes(term)));
  }, [list, filter]);
  const invites = overview?.invites.length ?? 0;
  const openRooms = overview?.rooms.length ?? 0;

  async function send() {
    const name = usernameFrom(username) ?? username.trim();
    if (!name) return;
    setAddError(null);
    try {
      await writes.requestFriend.mutateAsync(name);
      setUsername('');
      setAdding(false);
      toast.show('Friend request sent.', 'success');
    } catch (error) { setAddError(describeError(error)); }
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

  return (
    <ScreenContainer edges={['top', 'left', 'right']} refreshControl={<RefreshControl refreshing={friends.isRefetching} onRefresh={() => void friends.refetch()} tintColor={colors.primary} colors={[colors.primary]} />}>
      <PageHeader title="Social" actions={(
        <>
          <IconButton outlined icon={searching ? 'close' : 'search-outline'} label={searching ? 'Close friend search' : 'Search friends'} onPress={() => { setSearching(!searching); setFilter(''); }} />
          <IconButton outlined icon="person-add-outline" label="Add friend" onPress={() => { setAddError(null); setAdding(true); }} />
        </>
      )} />

      {searching ? <TextInput label="Search friends" hideLabel value={filter} onChangeText={setFilter} autoFocus autoCorrect={false} autoCapitalize="none" placeholder="Search friends…" /> : null}

      {friends.isPending ? <SkeletonList rows={4} label="Loading friends" /> : friends.isError ? (
        <ErrorState message={describeError(friends.error)} onRetry={() => void friends.refetch()} />
      ) : (
        <View style={{ gap: spacing.sm }}>
          <SectionTitle title={`Friends (${list.length})`} action={incoming.length || outgoing.length ? (
            <Text variant="label" tone="primary" accessibilityRole="button" onPress={() => setShowRequests(true)} style={styles.link} suppressHighlighting>
              {incoming.length ? `Requests (${incoming.length})` : 'Requests'}
            </Text>
          ) : undefined} />
          {shown.length ? (
            <Card padded={false}>
              {shown.map((friend, index) => (
                <Pressable key={friend.username} accessibilityRole="button" accessibilityLabel={`${friend.display_name}, ${friend.online ? 'online' : 'offline'}`}
                  accessibilityHint="Shows actions for this friend" onPress={() => setSelected(friend)} android_ripple={{ color: colors.line }}
                  style={({ pressed }) => [styles.friend, index > 0 && styles.divider, pressed && { backgroundColor: colors.surfaceMuted }]}>
                  <View>
                    <Avatar baseUrl={api.baseUrl} avatar={friend.avatar} size={40} />
                    <View style={[styles.dot, { backgroundColor: friend.online ? colors.successText : colors.lineStrong }]} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>{friend.display_name}</Text>
                    <Text variant="caption" numberOfLines={1} style={{ color: friend.online ? colors.successText : colors.muted }}>{friend.online ? 'Online' : 'Offline'}</Text>
                  </View>
                  <Icon name="chevron-forward" size={16} color={colors.muted} />
                </Pressable>
              ))}
            </Card>
          ) : (
            <EmptyState icon="people-outline" title={filter ? 'No friends match.' : 'No friends yet.'} />
          )}
          <Button label="Find Friends" icon="search-outline" variant="outline" size="small" onPress={() => router.push('/find-friends')} />
        </View>
      )}

      <Pressable accessibilityRole="button" accessibilityLabel={`Study Rooms${invites ? `, ${invites} invitation${invites === 1 ? '' : 's'}` : ''}`}
        onPress={() => router.push('/study-rooms')} style={({ pressed }) => [styles.rooms, pressed && { backgroundColor: colors.surfaceMuted }]}>
        <View style={styles.roomsIcon}><Icon name="people-outline" size={20} color={colors.emptyIconInk} /></View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>Study Rooms</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {invites ? `${invites} invitation${invites === 1 ? '' : 's'} waiting` : openRooms ? `${openRooms} open room${openRooms === 1 ? '' : 's'}` : 'Study together with friends'}
          </Text>
        </View>
        {invites ? <View style={styles.count}><Text style={styles.countText}>{invites}</Text></View> : null}
        <Icon name="chevron-forward" size={16} color={colors.muted} />
      </Pressable>

      <BottomSheet visible={adding} onClose={() => !writes.requestFriend.isPending && setAdding(false)} title="Add a friend">
        <TextInput label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} autoFocus
          placeholder="username or profile link" returnKeyType="send" onSubmitEditing={() => void send()} error={addError ?? undefined} />
        <Button label="Send request" loading={writes.requestFriend.isPending} disabled={!username.trim()} onPress={() => void send()} />
        <Button label="Find Friends" variant="secondary" icon="search-outline" onPress={() => { setAdding(false); router.push('/find-friends'); }} />
      </BottomSheet>

      <BottomSheet visible={showRequests} onClose={() => setShowRequests(false)} title="Friend requests">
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
        {outgoing.length ? (
          <>
            <SectionTitle title="Sent" />
            {outgoing.map((person) => <Text key={person.username} variant="caption" tone="muted">{person.display_name} (@{person.username}) · Pending</Text>)}
          </>
        ) : null}
        {!incoming.length && !outgoing.length ? <Text tone="muted">No pending requests.</Text> : null}
      </BottomSheet>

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
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  link: { color: colors.link, paddingVertical: 8, paddingHorizontal: 4 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: spacing.md, paddingVertical: 10, minHeight: 60 },
  divider: { borderTopWidth: 1, borderTopColor: colors.line },
  dot: { position: 'absolute', right: -1, bottom: -1, width: 12, height: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.surface },
  rooms: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.panelBorder },
  roomsIcon: { width: 40, height: 40, borderRadius: radius.sm, backgroundColor: colors.emptyIconBg, alignItems: 'center', justifyContent: 'center' },
  count: { minWidth: 20, height: 20, paddingHorizontal: 5, borderRadius: radius.pill, backgroundColor: colors.dangerText, alignItems: 'center', justifyContent: 'center' },
  countText: { fontFamily: fonts.bold, fontSize: 11, lineHeight: 14, color: colors.onPrimary },
});
