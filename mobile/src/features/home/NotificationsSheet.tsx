import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import { BottomSheet, Button, EmptyState, Icon, IconButton, Notice, Text, useToast } from '../../components';
import { colors, fonts, radius, spacing } from '../../theme';
import { useDeadlineWrites, useReminders } from '../deadlines/api';
import { dateTimeLabel } from '../deadlines/logic';
import { useSocial } from '../social/SocialProvider';

/** Badge count for the bell, as the website counts it: room invitations plus deadline reminders. */
export function useNotificationCount() {
  const { overview } = useSocial();
  const reminders = useReminders();
  return (overview?.invites.length ?? 0) + (reminders.data?.notifications.length ?? 0);
}

/**
 * The website's notifications panel (App.vue #notifications-panel): room invitations to answer and
 * delivered deadline reminders to open or dismiss. Opened from the bell on Home.
 */
export function NotificationsSheet({ visible, onClose, timeFormat = '12h' }: { visible: boolean; onClose: () => void; timeFormat?: '12h' | '24h' }) {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const { overview, refreshRooms } = useSocial();
  const reminders = useReminders();
  const { dismissReminder } = useDeadlineWrites();
  const [busy, setBusy] = useState<string | null>(null);
  const invites = overview?.invites ?? [];
  const items = reminders.data?.notifications ?? [];

  async function respond(roomId: string, accept: boolean) {
    setBusy(roomId);
    try {
      await api.post(`/api/rooms/${roomId}/invitation`, { accept });
      if (accept) { onClose(); router.push({ pathname: '/room/[id]', params: { id: roomId } }); }
    } catch (error) { toast.show(describeError(error), 'error'); }
    finally { setBusy(null); void refreshRooms(); }
  }
  function openDeadline(id: number) {
    onClose();
    router.push({ pathname: '/deadline-editor', params: { id: String(id) } });
  }

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Notifications">
      {invites.map((invite) => (
        <View key={invite.room_id} style={styles.item}>
          <View style={styles.icon}><Icon name="people-outline" size={18} color={colors.emptyIconInk} /></View>
          <View style={styles.text}>
            <Text variant="caption"><Text variant="caption" style={styles.strong}>{invite.sender.display_name}</Text> invited you to study · room {invite.code}</Text>
            <View style={styles.actions}>
              <Button label="Join" size="small" fullWidth={false} loading={busy === invite.room_id} disabled={!!busy} onPress={() => void respond(invite.room_id, true)} />
              <Button label="Decline" variant="secondary" size="small" fullWidth={false} disabled={!!busy} onPress={() => void respond(invite.room_id, false)} />
            </View>
          </View>
        </View>
      ))}
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          <View style={styles.icon}><Icon name="notifications-outline" size={18} color={colors.emptyIconInk} /></View>
          <View style={styles.text}>
            <Text variant="bodyStrong" numberOfLines={2} accessibilityRole="button" accessibilityLabel={`${item.title}, due ${dateTimeLabel(item.due_at, timeFormat)}`} onPress={() => openDeadline(item.deadline_id)}>{item.title}</Text>
            <Text variant="caption" tone="muted">Due {dateTimeLabel(item.due_at, timeFormat)}</Text>
          </View>
          <IconButton icon="close" label={`Dismiss reminder for ${item.title}`} disabled={dismissReminder.isPending} onPress={() => dismissReminder.mutate(item.id)} />
        </View>
      ))}
      {reminders.isError ? <Notice tone="info" message="Reminders could not be checked. They will be checked again shortly." /> : null}
      {!invites.length && !items.length ? (
        <EmptyState icon="notifications-outline" title="You’re all caught up" message="Study invitations and deadline reminders appear here." />
      ) : null}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 4 },
  icon: { width: 34, height: 34, borderRadius: radius.sm, backgroundColor: colors.emptyIconBg, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 6, minWidth: 0 },
  strong: { fontFamily: fonts.bold },
  actions: { flexDirection: 'row', gap: 6 },
});
