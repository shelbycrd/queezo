import { ScreenContainer } from '../../../src/components';
import { ProfileView } from '../../../src/features/social/ProfileView';

/** Your profile. Settings, data export and sign-out are in the Settings hub (the profile's ⋯ button). */
export default function Profile() {
  return (
    <ScreenContainer edges={['top', 'left', 'right']}>
      <ProfileView username={null} />
    </ScreenContainer>
  );
}
