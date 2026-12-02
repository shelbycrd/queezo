import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { describeError } from '../../src/api/errors';
import { useAuthController, useAuthState } from '../../src/auth/AuthProvider';
import { Button, Card, Logo, Notice, ScreenContainer, Text, TextInput, type InputHandle } from '../../src/components';
import { spacing } from '../../src/theme';

export default function Login() {
  const controller = useAuthController();
  const state = useAuthState();
  const router = useRouter();
  const passwordRef = useRef<InputHandle | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const expired = state.status === 'unauthenticated' && state.reason === 'expired';

  async function submit() {
    if (busy) return;
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await controller.login({ email: email.trim(), password });
    } catch (e) {
      setError(describeError(e));
      setBusy(false);
    }
  }

  return (
    <ScreenContainer centered>
      <View style={styles.hero}>
        <Logo size={88} />
        <Text variant="title">Welcome back</Text>
        <Text tone="muted">Sign in with your Queezo account.</Text>
      </View>
      {expired ? <Notice tone="info" message="Your session ended. Please sign in again." /> : null}
      <Card>
        <TextInput
          label="Email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          blurOnSubmit={false}
        />
        <TextInput
          inputRef={(h) => { passwordRef.current = h; }}
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoCapitalize="none"
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        <Notice message={error} />
        <Button label="Sign in" onPress={() => void submit()} loading={busy} />
      </Card>
      <Button label="New to Queezo? Create an account" variant="outline" disabled={busy} onPress={() => router.push('/signup')} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({ hero: { alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm } });
