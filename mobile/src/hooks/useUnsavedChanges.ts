import { useNavigation, usePreventRemove } from 'expo-router';
import { useCallback, useRef } from 'react';
import { Alert } from 'react-native';

/**
 * Ask before leaving an editor with unsaved changes (back button, swipe, header back), like the website's
 * editors. Call `allowLeave()` right before navigating away after a successful save.
 */
export function useUnsavedChanges(dirty: boolean, message = 'Your changes have not been saved.') {
  const navigation = useNavigation();
  const allowed = useRef(false);
  usePreventRemove(dirty && !allowed.current, ({ data }) => {
    // `allowLeave()` and the navigation can happen in the same tick, before a re-render lifts the guard.
    if (allowed.current) { navigation.dispatch(data.action); return; }
    Alert.alert('Discard changes?', message, [
      { text: 'Keep editing', style: 'cancel' },
      { text: 'Discard', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });
  return useCallback(() => { allowed.current = true; }, []);
}
