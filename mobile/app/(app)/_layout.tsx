import { Stack } from 'expo-router';
import { PomodoroProvider } from '../../src/features/pomodoro/PomodoroProvider';
import { DeviceProvider } from '../../src/features/settings/DeviceProvider';
import { InvitePrompt } from '../../src/features/social/InvitePrompt';
import { SocialProvider } from '../../src/features/social/SocialProvider';
import { colors, fonts } from '../../src/theme';

/** Signed-in area: the tab bar plus full-screen tools and study flows pushed above it. */
export default function AppLayout() {
  return (
    <DeviceProvider>
    <PomodoroProvider>
      <SocialProvider>
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: colors.background },
          headerTintColor: colors.ink,
          headerTitleStyle: { fontFamily: fonts.bold },
          headerShadowVisible: false,
          headerBackButtonDisplayMode: 'minimal',
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="deck/[id]" options={{ title: 'Deck' }} />
        <Stack.Screen name="card-editor" options={{ title: 'Flashcard', presentation: 'modal' }} />
        <Stack.Screen name="deck-import" options={{ title: 'Import cards', presentation: 'modal' }} />
        <Stack.Screen name="study/[id]" options={{ title: 'Classic study', gestureEnabled: false }} />
        <Stack.Screen name="summary/[id]" options={{ title: 'Session summary' }} />
        <Stack.Screen name="multiple-choice/[id]" options={{ title: 'Multiple-Choice', gestureEnabled: false }} />
        <Stack.Screen name="gwa" options={{ title: 'GWA Calculator' }} />
        <Stack.Screen name="pomodoro" options={{ title: 'Pomodoro' }} />
        <Stack.Screen name="schedule" options={{ title: 'Class Schedule' }} />
        <Stack.Screen name="schedule-subject" options={{ title: 'Class', presentation: 'modal' }} />
        <Stack.Screen name="schedule-history" options={{ title: 'Schedule history' }} />
        <Stack.Screen name="deadlines" options={{ title: 'Deadline Tracker' }} />
        <Stack.Screen name="deadline-editor" options={{ title: 'Deadline', presentation: 'modal' }} />
        <Stack.Screen name="deadline-preferences" options={{ title: 'Reminder preferences', presentation: 'modal' }} />
        <Stack.Screen name="user/[username]" options={{ title: 'Profile' }} />
        <Stack.Screen name="profile-edit" options={{ title: 'Edit profile', presentation: 'modal' }} />
        <Stack.Screen name="account" options={{ title: 'Account settings' }} />
        <Stack.Screen name="achievements" options={{ title: 'Achievements' }} />
        <Stack.Screen name="shared/[token]" options={{ title: 'Shared deck' }} />
        <Stack.Screen name="shared-practice/[token]" options={{ title: 'Practice', gestureEnabled: false }} />
        <Stack.Screen name="room/[id]" options={{ title: 'Study Room', gestureEnabled: false }} />
        <Stack.Screen name="settings" options={{ title: 'Sounds & notifications' }} />
        <Stack.Screen name="search" options={{ title: 'Search' }} />
        <Stack.Screen name="settings-hub" options={{ title: 'Settings' }} />
        <Stack.Screen name="study-rooms" options={{ title: 'Study Rooms' }} />
        <Stack.Screen name="find-friends" options={{ title: 'Find Friends' }} />
        <Stack.Screen name="showcase" options={{ title: 'Showcase' }} />
      </Stack>
      <InvitePrompt />
      </SocialProvider>
    </PomodoroProvider>
    </DeviceProvider>
  );
}
