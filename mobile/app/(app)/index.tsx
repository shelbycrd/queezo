import { useRouter } from 'expo-router';
import { useState } from 'react';
import { useAuthController, useUser } from '../../src/auth/AuthProvider';
import { Button, Card, ConfirmDialog, ListItem, Notice, ScreenContainer, ScreenHeader, Text } from '../../src/components';

export default function Home() {
  const controller = useAuthController();
  const user = useUser();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  if (!user) return null;

  async function signOut() {
    setBusy(true);
    const { revoked } = await controller.logout();
    // The route guard has already moved to sign-in; this only matters if the screen is still mounted.
    if (!revoked) setNotice('Signed out here. Queezo could not be reached to end the session on the server.');
    setConfirming(false);
    setBusy(false);
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <ScreenHeader title={`Hi, ${user.display_name}`} subtitle="Welcome to Queezo" />
      <Card padded={false}>
        <ListItem leadingIcon="person-outline" title={`@${user.username}`} subtitle={user.email} />
      </Card>
      <Card padded={false}>
        <ListItem
          leadingIcon="albums-outline"
          title="My flashcard decks"
          subtitle="View the decks on your account"
          onPress={() => router.push('/decks')}
        />
        {__DEV__ ? (
          <ListItem leadingIcon="color-palette-outline" title="Component showcase" subtitle="Development only" onPress={() => router.push('/showcase')} />
        ) : null}
      </Card>
      <Notice tone="info" message={notice} />
      <Button label="Sign out" variant="outline" icon="log-out-outline" onPress={() => setConfirming(true)} />
      <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>Dashboard and navigation arrive in a later phase.</Text>
      <ConfirmDialog
        visible={confirming}
        destructive
        loading={busy}
        title="Sign out?"
        message="You'll need to sign in again to see your decks."
        confirmLabel="Sign out"
        onConfirm={() => void signOut()}
        onCancel={() => setConfirming(false)}
      />
    </ScreenContainer>
  );
}
