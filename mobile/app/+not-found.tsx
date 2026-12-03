import { useRouter } from 'expo-router';
import { Button, EmptyState, ScreenContainer } from '../src/components';

/** Unknown or malformed links land here instead of a blank screen. */
export default function NotFound() {
  const router = useRouter();
  return (
    <ScreenContainer centered>
      <EmptyState icon="help-circle-outline" title="This link isn’t available" message="It may be mistyped, or the deck, profile or room may no longer be shared with you." />
      <Button label="Go to Queezo" onPress={() => router.replace('/')} />
    </ScreenContainer>
  );
}
