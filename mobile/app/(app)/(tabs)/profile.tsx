import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { describeError } from '../../../src/api/errors';
import { keys, useApi } from '../../../src/api/hooks';
import { useAuthController, useUser } from '../../../src/auth/AuthProvider';
import {
  Button, Card, ConfirmDialog, ErrorState, ListItem, Notice, ScreenContainer, SectionTitle, SkeletonList, Text, useToast,
} from '../../../src/components';
import { shareExport, type ExportSummary } from '../../../src/features/profile/exportData';
import { ProfileView } from '../../../src/features/social/ProfileView';
import { colors } from '../../../src/theme';

/** Your profile (editable), achievements, data export and sign-out. */
export default function Profile() {
  const router = useRouter();
  const controller = useAuthController();
  const user = useUser();
  const toast = useToast();
  const { api, userId, signedIn } = useApi();
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState<string | null>(null);

  const exports = useQuery({
    queryKey: [...keys.profile(userId), 'export'],
    queryFn: ({ signal }) => api.get<ExportSummary>('/api/export/summary', { signal }),
    enabled: signedIn,
  });

  if (!user) return null;

  async function signOut() {
    setSigningOut(true);
    // Unregister this phone's push token while the session is still valid. If sign-out cannot reach the
    // server, this is what stops invitations for this account from reaching the phone afterwards.
    await api.delete('/api/push/token').catch(() => {});
    const { revoked } = await controller.logout();
    // The route guard has already moved to sign-in; this only matters if the screen is still mounted.
    if (!revoked) setNotice('Signed out here. Queezo could not be reached to end the session on the server.');
    setConfirming(false);
    setSigningOut(false);
  }

  async function runExport(path: string) {
    const token = controller.getToken();
    if (!token || exporting) return;
    setExporting(path);
    try {
      await shareExport(api.baseUrl, token, path);
    } catch (error) {
      toast.show(error instanceof Error ? error.message : 'The export failed.', 'error');
    } finally {
      setExporting(null);
    }
  }


  return (
    <ScreenContainer edges={['left', 'right']}>
      <ProfileView username={null} />

      <Card>
        <SectionTitle title="Your data" />
        <Text variant="caption" tone="muted">Download a copy of what Queezo stores for your account. The file opens in your share sheet.</Text>
        {exports.isPending ? <SkeletonList rows={2} label="Loading export summary" /> : exports.isError ? (
          <ErrorState title="Couldn’t load the export summary" message={describeError(exports.error)} onRetry={() => void exports.refetch()} />
        ) : (
          <>
            <Button label="Export everything (JSON)" variant="secondary" fullWidth={false} style={{ alignSelf: 'flex-start' }} icon="download-outline" loading={exporting === 'data.json'} disabled={!!exporting} onPress={() => void runExport('data.json')} />
            <Card padded={false} style={{ shadowOpacity: 0, elevation: 0 }}>
              {exports.data.tables.map((table) => (
                <ListItem
                  key={table.key}
                  title={`${table.label} (CSV)`}
                  subtitle={`${table.count} row${table.count === 1 ? '' : 's'}`}
                  onPress={exporting ? undefined : () => void runExport(`${table.key}.csv`)}
                  accessibilityHint="Exports this table and opens the share sheet"
                />
              ))}
            </Card>
            <Text variant="caption" tone="muted">The JSON file also includes: {exports.data.also_in_json.join('; ')}.</Text>
          </>
        )}
      </Card>

      <Card padded={false}>
        <ListItem leadingIcon="notifications-outline" title="Sounds & notifications" onPress={() => router.push('/settings')} />
        <ListItem leadingIcon="search-outline" title="Search Queezo" onPress={() => router.push('/search')} />
        {__DEV__ ? <ListItem leadingIcon="color-palette-outline" title="Component showcase (dev only)" onPress={() => router.push('/showcase')} /> : null}
      </Card>

      <Notice tone="info" message={notice} />
      <Button label="Sign out" variant="destructive" icon="log-out-outline" fullWidth={false} style={{ alignSelf: 'center' }} onPress={() => setConfirming(true)} />
      <Text variant="caption" tone="muted" style={{ textAlign: 'center', color: colors.muted }}>Queezo Mobile</Text>
      <ConfirmDialog
        visible={confirming}
        destructive
        loading={signingOut}
        title="Sign out?"
        message="You'll need to sign in again to see your decks. Your Pomodoro timer pauses and stays saved on this device."
        confirmLabel="Sign out"
        onConfirm={() => void signOut()}
        onCancel={() => setConfirming(false)}
      />
    </ScreenContainer>
  );
}
