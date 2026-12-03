import { Redirect, useLocalSearchParams } from 'expo-router';

/** Website-style room link (/rooms/<id>). The room screen checks membership with the server. */
export default function RoomAlias() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/room/[id]', params: { id: String(id).toLowerCase() } }} />;
}
