import { useRouter } from 'expo-router';
import { useState } from 'react';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useApi } from '../../src/api/hooks';
import {
  Badge, Button, Card, EmptyState, ListItem, ScreenContainer, SectionTitle, SkeletonList, Text, TextInput, useToast,
} from '../../src/components';
import { roomReference } from '../../src/features/rooms/logic';
import { useSocial } from '../../src/features/social/SocialProvider';
import { colors, spacing } from '../../src/theme';

const PHASE: Record<string, string> = { lobby: 'In the lobby', results: 'Showing results' };

/** Study Rooms: invitations to answer, rooms you are in, and rejoining by code. Rooms start from a friend. */
export default function StudyRooms() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const { overview, refreshRooms } = useSocial();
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
  const refresh = () => { setRefreshing(true); void refreshRooms().finally(() => setRefreshing(false)); };

  return (
    <ScreenContainer edges={['left', 'right', 'bottom']} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}>
      {!overview ? <SkeletonList rows={3} label="Loading rooms" /> : (
        <>
          {overview.invites.length ? (
            <View style={{ gap: spacing.sm }}>
              <SectionTitle title={`Invitations (${overview.invites.length})`} />
              {overview.invites.map((invite) => (
                <Card key={invite.room_id}>
                  <Text variant="bodyStrong">{invite.sender.display_name} invited you to study</Text>
                  <Text variant="caption" tone="muted">Room {invite.code} · {new Date(invite.sent_at).toLocaleString()}</Text>
                  <View style={styles.row}>
                    <Button label="Join" size="small" fullWidth={false} loading={busy === invite.room_id} disabled={!!busy} onPress={() => void respond(invite.room_id, true)} />
                    <Button label="Decline" variant="secondary" size="small" fullWidth={false} disabled={!!busy} onPress={() => void respond(invite.room_id, false)} />
                  </View>
                </Card>
              ))}
            </View>
          ) : null}
          {overview.rooms.length ? (
            <View style={{ gap: spacing.sm }}>
              <SectionTitle title="Your rooms" />
              <Card padded={false}>
                {overview.rooms.map((room) => (
                  <ListItem key={room.id} leadingIcon="people-outline" title={`Room ${room.code}`} subtitle={PHASE[room.phase] ?? 'Session in progress'}
                    trailing={<Badge label={room.phase} tone="neutral" />} onPress={() => router.push({ pathname: '/room/[id]', params: { id: room.id } })} />
                ))}
              </Card>
            </View>
          ) : null}
          {!overview.rooms.length && !overview.invites.length ? (
            <EmptyState icon="people-outline" title="Study together" message="Open a friend from Social and invite them to a room. Rooms hold up to 6 people." />
          ) : null}
        </>
      )}
      <Card>
        <TextInput label="Rejoin with a room code" value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} maxLength={80}
          placeholder="e.g. 3FA9C21B" hint="Works for rooms you are already a member of." returnKeyType="go" onSubmitEditing={() => void join()} />
        <Button label="Open room" variant="secondary" size="small" fullWidth={false} style={{ alignSelf: 'flex-start' }} loading={busy === 'code'} disabled={!code.trim() || !!busy} onPress={() => void join()} />
      </Card>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
