import { Linking } from 'react-native';
import { Button, Card, Notice, ScreenContainer, SectionTitle, Text, ToggleRow } from '../../src/components';
import { haptic, playSound } from '../../src/features/settings/feedback';
import { useDevice } from '../../src/features/settings/DeviceProvider';

/** Sound, haptic and notification settings for this account on this device (website: Account → Sound). */
export default function Settings() {
  const { preferences, setPreference, permission, askPermission, pushStatus } = useDevice();
  const notify = (key: 'pomodoroNotifications' | 'deadlineNotifications' | 'inviteNotifications') => async (value: boolean) => {
    await setPreference(key, value);
    if (value && permission === 'undetermined') await askPermission();
  };
  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Card>
        <SectionTitle title="Sound and touch" />
        <ToggleRow label="Study sounds" hint="Card saves, answers, room locks and the Pomodoro button, like the website." value={preferences.sounds}
          onChange={(value) => { void setPreference('sounds', value).then(() => { if (value) playSound('correct'); }); }} />
        <ToggleRow label="Room chat sounds" hint="A soft pop when someone else writes in a study room." value={preferences.chatSounds} disabled={!preferences.sounds}
          onChange={(value) => void setPreference('chatSounds', value)} />
        <ToggleRow label="Haptics" hint="Light vibrations for answers, locks and timer changes." value={preferences.haptics}
          onChange={(value) => { void setPreference('haptics', value).then(() => { if (value) haptic('success'); }); }} />
        <Text variant="caption" tone="muted">Sounds follow your phone's silent switch and media volume.</Text>
      </Card>

      <Card>
        <SectionTitle title="Notifications" />
        {permission === 'denied' ? (
          <>
            <Notice message="Notifications are turned off for Queezo in system settings." />
            <Button label="Open system settings" variant="outline" onPress={() => void Linking.openSettings()} />
          </>
        ) : permission === 'undetermined' ? (
          <Button label="Allow notifications" icon="notifications-outline" onPress={() => void askPermission()} />
        ) : null}
        <ToggleRow label="Pomodoro" hint="When a study interval or break ends." value={preferences.pomodoroNotifications} onChange={(value) => void notify('pomodoroNotifications')(value)} />
        <ToggleRow label="Deadline reminders" hint="At the times set in each deadline or your reminder defaults." value={preferences.deadlineNotifications} onChange={(value) => void notify('deadlineNotifications')(value)} />
        <ToggleRow label="Study room invitations" hint="When a friend invites you, even while Queezo is closed." value={preferences.inviteNotifications} onChange={(value) => void notify('inviteNotifications')(value)} />
        <Text variant="caption" tone="muted">Invitations: {pushStatus}</Text>
        <Text variant="caption" tone="muted">These settings apply to this account on this phone only. Signing out removes this phone's scheduled notifications.</Text>
      </Card>
    </ScreenContainer>
  );
}
