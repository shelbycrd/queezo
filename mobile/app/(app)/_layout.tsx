import { Stack } from 'expo-router';
import { colors, fonts } from '../../src/theme';

export default function AppLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.background },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.bold },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.background },
      }}
    >
      <Stack.Screen name="index" options={{ title: 'Queezo' }} />
      <Stack.Screen name="decks" options={{ title: 'My decks' }} />
      <Stack.Screen name="showcase" options={{ title: 'Showcase' }} />
    </Stack>
  );
}
