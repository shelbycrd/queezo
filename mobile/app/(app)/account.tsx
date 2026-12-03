import { useState } from 'react';
import { describeError } from '../../src/api/errors';
import { useAuthController, useUser } from '../../src/auth/AuthProvider';
import { Button, Card, Notice, ScreenContainer, SectionTitle, Text, TextInput, useToast } from '../../src/components';
import { maskedEmail, passwordChangeProblem, PASSWORD_MIN, useSocialWrites } from '../../src/features/social/api';

/** Account settings: masked email and password change. A password change signs out every session. */
export default function Account() {
  const controller = useAuthController();
  const user = useUser();
  const toast = useToast();
  const { changePassword } = useSocialWrites();
  const [current, setCurrent] = useState('');
  const [replacement, setReplacement] = useState('');
  const [confirm, setConfirm] = useState('');
  const [problem, setProblem] = useState<string | null>(null);

  async function submit() {
    if (changePassword.isPending) return;
    const local = passwordChangeProblem({ current, replacement, confirm });
    if (local) { setProblem(local); return; }
    setProblem(null);
    try {
      const result = await changePassword.mutateAsync({ current_password: current, new_password: replacement, confirm_password: confirm });
      // The server ended every session, including this one; sign out locally and return to sign-in.
      toast.show(result?.message ?? 'Password changed. Log in again with your new password.', 'success');
      await controller.logout();
    } catch (error) {
      setProblem(describeError(error));
    } finally {
      setCurrent(''); setReplacement(''); setConfirm('');
    }
  }

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Card>
        <SectionTitle title="Account" />
        <Text>Username: @{user?.username}</Text>
        <Text>Email: {maskedEmail(user?.email)}</Text>
      </Card>
      <Card>
        <SectionTitle title="Change password" />
        <TextInput label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoCapitalize="none" textContentType="password" autoComplete="current-password" />
        <TextInput label="New password" value={replacement} onChangeText={setReplacement} secureTextEntry autoCapitalize="none" textContentType="newPassword"
          autoComplete="new-password" hint={`At least ${PASSWORD_MIN} characters.`} />
        <TextInput label="Confirm new password" value={confirm} onChangeText={setConfirm} secureTextEntry autoCapitalize="none" textContentType="newPassword" />
        <Notice message={problem} />
        <Button label="Change password" loading={changePassword.isPending} onPress={() => void submit()} />
        <Text variant="caption" tone="muted">Changing your password signs you out everywhere, including the website and this app.</Text>
      </Card>
    </ScreenContainer>
  );
}
