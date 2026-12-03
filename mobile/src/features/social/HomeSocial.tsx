import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import { Avatar, Button, Card, ListItem, SectionTitle, SkeletonList, Text, TextInput, useToast } from '../../components';
import { colors, fonts, radius, spacing } from '../../theme';
import { plural } from '../flashcards/logic';
import { sortFriends, useCommunityDecks, useFriends, useSocialWrites } from './api';
import { useSocial } from './SocialProvider';

/** Room invitations waiting for an answer, on Home. */
export function HomeInvitations() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const { overview, refreshRooms } = useSocial();
  const [busy, setBusy] = useState<string | null>(null);
  if (!overview?.invites.length) return null;
  async function respond(roomId: string, accept: boolean) {
    setBusy(roomId);
    try {
      await api.post(`/api/rooms/${roomId}/invitation`, { accept });
      if (accept) router.push({ pathname: '/room/[id]', params: { id: roomId } });
    } catch (error) { toast.show(describeError(error), 'error'); }
    finally { setBusy(null); void refreshRooms(); }
  }
  return (
    <Card>
      <SectionTitle title={`Room invitations (${overview.invites.length})`} />
      {overview.invites.slice(0, 3).map((invite) => (
        <View key={invite.room_id} style={styles.inviteRow}>
          <Text variant="caption" style={styles.inviteText}><Text variant="caption" style={{ fontFamily: fonts.bold }}>{invite.sender.display_name}</Text> invited you · room {invite.code}</Text>
          <View style={styles.actions}>
            <Button label="Join" size="small" fullWidth={false} loading={busy === invite.room_id} disabled={!!busy} onPress={() => void respond(invite.room_id, true)} />
            <Button label="Decline" variant="secondary" size="small" fullWidth={false} disabled={!!busy} onPress={() => void respond(invite.room_id, false)} />
          </View>
        </View>
      ))}
    </Card>
  );
}

/** Friends widget: online first, open a profile or start a study room. */
export function HomeFriends() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const friends = useFriends();
  const { inviteToRoom } = useSocialWrites();
  const [inviting, setInviting] = useState<string | null>(null);
  const list = sortFriends(friends.data?.friends ?? []).slice(0, 5);
  async function studyTogether(username: string) {
    setInviting(username);
    try {
      const room = await inviteToRoom.mutateAsync(username);
      router.push({ pathname: '/room/[id]', params: { id: room.id } });
    } catch (error) { toast.show(describeError(error), 'error'); }
    finally { setInviting(null); }
  }
  return (
    <Card>
      <SectionTitle title="Friends" action={<Button label="All" variant="secondary" size="small" fullWidth={false} onPress={() => router.push('/social')} />} />
      {friends.isPending ? <SkeletonList rows={2} label="Loading friends" /> : friends.isError ? (
        <Text tone="muted">Friends could not be loaded.</Text>
      ) : list.length ? list.map((friend) => (
        <View key={friend.username} style={styles.friendRow}>
          <View>
            <Avatar baseUrl={api.baseUrl} avatar={friend.avatar} size={38} />
            <View style={[styles.dot, { backgroundColor: friend.online ? colors.successText : colors.lineStrong }]} accessibilityLabel={friend.online ? 'Online' : 'Offline'} />
          </View>
          <Text variant="bodyStrong" style={{ flex: 1, fontSize: 14.5 }} numberOfLines={1} onPress={() => router.push({ pathname: '/user/[username]', params: { username: friend.username } })}>
            {friend.display_name}
          </Text>
          <Button label="Study" icon="people-outline" variant="secondary" size="small" fullWidth={false} loading={inviting === friend.username} disabled={!!inviting}
            accessibilityHint={`Creates a study room and invites ${friend.display_name}`} onPress={() => void studyTogether(friend.username)} />
        </View>
      )) : <Text variant="caption" tone="muted">Add friends from the Social tab to study together.</Text>}
      {friends.data?.incoming.length ? <Text variant="caption" tone="primary" onPress={() => router.push('/social')}>{plural(friends.data.incoming.length, 'friend request')} waiting</Text> : null}
    </Card>
  );
}

/** Explore Public Decks: newest public decks, or a title search. */
export function HomeExplore() {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [applied, setApplied] = useState('');
  const decks = useCommunityDecks(applied);
  return (
    <Card>
      <SectionTitle title="Explore Public Decks" />
      <TextInput label="Search public decks" hideLabel value={query} onChangeText={setQuery} returnKeyType="search" placeholder="Search public decks…"
        maxLength={120} onSubmitEditing={() => setApplied(query.trim())} />
      {decks.isPending ? <SkeletonList rows={2} label="Loading public decks" /> : decks.isError ? (
        <Text tone="muted">{describeError(decks.error)}</Text>
      ) : decks.data.length ? (
        <Card padded={false} style={{ shadowOpacity: 0, elevation: 0 }}>
          {decks.data.slice(0, 5).map((deck) => (
            <ListItem key={deck.share_token} leadingIcon="globe-outline" title={deck.title} subtitle={plural(deck.card_count, 'card')}
              onPress={() => router.push({ pathname: '/shared/[token]', params: { token: deck.share_token } })} />
          ))}
        </Card>
      ) : <Text tone="muted">{applied ? `No public decks match “${applied}”.` : 'No public decks yet.'}</Text>}
      {applied ? <Button label="Clear search" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} onPress={() => { setQuery(''); setApplied(''); }} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  inviteRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  inviteText: { flexGrow: 1, flexShrink: 1, flexBasis: 150 },
  actions: { flexDirection: 'row', gap: 6 },
  // Website .home-friend rows: 42px avatar, 12px presence dot, compact actions.
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dot: { position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.surface },
});
