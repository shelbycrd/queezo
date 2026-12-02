import { focusManager, onlineManager } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { useEffect } from 'react';
import { AppState, Platform, type AppStateStatus } from 'react-native';

/** Teaches TanStack Query about foreground and connectivity so stale data refetches when the app returns. */
export function useAppLifecycle() {
  useEffect(() => {
    const onChange = (status: AppStateStatus) => {
      if (Platform.OS !== 'web') focusManager.setFocused(status === 'active');
    };
    const appSub = AppState.addEventListener('change', onChange);
    const netSub = Network.addNetworkStateListener((networkState) => {
      onlineManager.setOnline(networkState.isConnected !== false);
    });
    return () => {
      appSub.remove();
      netSub.remove();
    };
  }, []);
}
