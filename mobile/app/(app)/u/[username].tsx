import { Redirect, useLocalSearchParams } from 'expo-router';

/** Website-style profile link (/u/<username>), used by Universal Links and App Links. */
export default function ProfileAlias() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return <Redirect href={{ pathname: '/user/[username]', params: { username: String(username).toLowerCase() } }} />;
}
