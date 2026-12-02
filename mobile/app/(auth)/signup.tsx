import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useAuthController } from '../../src/auth/AuthProvider';
import { Button, Card, Logo, Notice, ScreenContainer, Text, TextInput } from '../../src/components';
import { fieldErrorsFrom } from '../../src/features/auth/fieldErrors';
import { spacing } from '../../src/theme';

export default function Signup() {
  const controller = useAuthController();
  const router = useRouter();
  const [form, setForm] = useState({ display_name: '', username: '', email: '', password: '', confirm_password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }));

  async function submit() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setFieldErrors({});
    try {
      await controller.signup({ ...form, display_name: form.display_name.trim(), username: form.username.trim(), email: form.email.trim() });
    } catch (e) {
      const fields = fieldErrorsFrom(e);
      setFieldErrors(fields);
      // A 403 (public sign-up closed) surfaces the backend's own message through describeError.
      setError(Object.keys(fields).length ? 'Please fix the highlighted fields.' : describeError(e));
      setBusy(false);
    }
  }

  return (
    <ScreenContainer>
      <View style={styles.hero}>
        <Logo size={72} />
        <Text variant="title">Create your account</Text>
        <Text tone="muted">Registration follows the same rules as the website.</Text>
      </View>
      <Card>
        <TextInput label="Display name" value={form.display_name} onChangeText={set('display_name')} returnKeyType="next" error={fieldErrors.display_name} />
        <TextInput label="Username" value={form.username} onChangeText={set('username')} autoCapitalize="none" autoCorrect={false} returnKeyType="next" error={fieldErrors.username} />
        <TextInput label="Email" value={form.email} onChangeText={set('email')} autoCapitalize="none" keyboardType="email-address" autoComplete="email" returnKeyType="next" error={fieldErrors.email} />
        <TextInput label="Password" value={form.password} onChangeText={set('password')} secureTextEntry autoCapitalize="none" textContentType="newPassword" returnKeyType="next" error={fieldErrors.password} />
        <TextInput
          label="Confirm password"
          value={form.confirm_password}
          onChangeText={set('confirm_password')}
          secureTextEntry
          autoCapitalize="none"
          textContentType="newPassword"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
          error={fieldErrors.confirm_password}
        />
        <Notice message={error} />
        <Button label="Create account" onPress={() => void submit()} loading={busy} />
      </Card>
      <Button label="Already have an account? Sign in" variant="outline" disabled={busy} onPress={() => router.replace('/login')} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({ hero: { alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm } });
