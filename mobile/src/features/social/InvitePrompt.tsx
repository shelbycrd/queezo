import { useRouter } from 'expo-router';
import { useState } from 'react';
import { describeError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import { Modal, Button, Text, useToast } from '../../components';
import { useSocial } from './SocialProvider';

/** App-wide prompt for a room invitation that arrives while Queezo is open (the website's invite popup). */
export function InvitePrompt() {
  const router = useRouter();
  const toast = useToast();
  const { api } = useApi();
  const { popup, dismissPopup, refreshRooms } = useSocial();
  const [busy, setBusy] = useState(false);
  if (!popup) return null;
  async function respond(accept: boolean) {
    if (!popup || busy) return;
    setBusy(true);
    try {
      await api.post(`/api/rooms/${popup.room_id}/invitation`, { accept });
      dismissPopup();
      if (accept) router.push({ pathname: '/room/[id]', params: { id: popup.room_id } });
    } catch (error) {
      toast.show(describeError(error), 'error');
      dismissPopup();
    } finally {
      setBusy(false);
      void refreshRooms();
    }
  }
  return (
    <Modal visible onClose={dismissPopup} title="Study room invitation" footer={
      <>
        <Button label="Join room" loading={busy} onPress={() => void respond(true)} />
        <Button label="Decline" variant="outline" disabled={busy} onPress={() => void respond(false)} />
        <Button label="Later" variant="outline" disabled={busy} onPress={dismissPopup} />
      </>
    }>
      <Text>{popup.sender.display_name} (@{popup.sender.username}) invited you to study together in room {popup.code}.</Text>
    </Modal>
  );
}
