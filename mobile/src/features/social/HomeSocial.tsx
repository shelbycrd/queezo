import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import { Avatar, Button, Card, DeckTile, SectionTitle, SkeletonList, Text, TextAction, useToast } from '../../components';
import { colors, radius, spacing } from '../../theme';
import { plural } from '../flashcards/logic';
import { sortFriends, useCommunityDecks, useFriends, useSocialWrites } from './api';

/** Friends widget: up to three friends, online first, to open a profile or start a study room. */
export function HomeFriends() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const friends = useFriends();
  const { inviteToRoom } = useSocialWrites();
  const [inviting, setInviting] = useState<string | null>(null);
  const list = sortFriends(friends.data?.friends ?? []).slice(0, 3);
  // Nothing to show yet: the Social tab is where friends are added.
  if (friends.isSuccess && !list.length && !friends.data.incoming.length) return null;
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
      <SectionTitle title="Friends" action={<TextAction label="View all" accessibilityLabel="View all friends" onPress={() => router.push('/social')} />} />
      {friends.isPending ? <SkeletonList rows={2} label="Loading friends" /> : friends.isError ? (
        <Text tone="muted">Friends could not be loaded.</Text>
      ) : list.map((friend) => (
        <View key={friend.username} style={styles.friendRow}>
          <View>
            <Avatar baseUrl={api.baseUrl} avatar={friend.avatar} size={36} />
            <View style={[styles.dot, { backgroundColor: friend.online ? colors.successText : colors.lineStrong }]} accessibilityLabel={friend.online ? 'Online' : 'Offline'} />
          </View>
          <Text variant="bodyStrong" style={{ flex: 1, fontSize: 14.5 }} numberOfLines={1} accessibilityRole="link"
            onPress={() => router.push({ pathname: '/user/[username]', params: { username: friend.username } })}>
            {friend.display_name}
          </Text>
          <Button label="Study" variant="secondary" size="small" fullWidth={false} loading={inviting === friend.username} disabled={!!inviting}
            accessibilityHint={`Creates a study room and invites ${friend.display_name}`} onPress={() => void studyTogether(friend.username)} />
        </View>
      ))}
      {friends.data?.incoming.length ? <Text variant="caption" tone="primary" accessibilityRole="button" onPress={() => router.push('/social')}>{plural(friends.data.incoming.length, 'friend request')} waiting</Text> : null}
    </Card>
  );
}

/** Public Decks on Home: the four newest, as the website's deck tiles. Search lives on the Decks tab. */
export function HomeExplore() {
  const router = useRouter();
  const decks = useCommunityDecks('');
  const items = (decks.data ?? []).slice(0, 4);
  const rows = [items.slice(0, 2), items.slice(2, 4)].filter((row) => row.length);
  return (
    <View style={{ gap: spacing.sm }}>
      <SectionTitle title="Public Decks" action={<TextAction label="Explore all" accessibilityLabel="Explore all public decks"
        onPress={() => router.push({ pathname: '/flashcards', params: { tab: 'public' } })} />} />
      {decks.isError && decks.data ? <Text tone="muted">{describeError(decks.error)}</Text> : null}
      {decks.isPending ? <SkeletonList rows={2} label="Loading public decks" /> : decks.isError && !decks.data ? (
        <Text tone="muted">{describeError(decks.error)}</Text>
      ) : rows.length ? rows.map((row) => (
        <View key={row[0].share_token} style={styles.grid}>
          {row.map((deck) => (
            <DeckTile key={deck.share_token} title={deck.title} subtitle={plural(deck.card_count, 'flashcard')} colorKey={deck.share_token}
              onPress={() => router.push({ pathname: '/shared/[token]', params: { token: deck.share_token } })} />
          ))}
          {row.length === 1 ? <View style={{ flex: 1 }} /> : null}
        </View>
      )) : <Text variant="caption" tone="muted">No public decks yet.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  // Website .home-friend rows: avatar, presence dot, compact action.
  friendRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 2 },
  dot: { position: 'absolute', right: -2, bottom: -2, width: 12, height: 12, borderRadius: radius.pill, borderWidth: 2, borderColor: colors.surface },
  grid: { flexDirection: 'row', gap: 10 },
});
