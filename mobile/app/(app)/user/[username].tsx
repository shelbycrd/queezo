import { Stack, useLocalSearchParams } from 'expo-router';
import { useUser } from '../../../src/auth/AuthProvider';
import { ScreenContainer } from '../../../src/components';
import { ProfileView } from '../../../src/features/social/ProfileView';
import { useRecordVisit } from '../../../src/features/search/logic';

/** Another user's profile (the website's /u/<username>). Your own username shows your profile. */
export default function UserProfile() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const user = useUser();
  const own = user?.username === username;
  useRecordVisit(username ? `user:${username}` : null);
  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: own ? 'Your profile' : `@${username}` }} />
      <ProfileView username={own ? null : username} />
    </ScreenContainer>
  );
}
