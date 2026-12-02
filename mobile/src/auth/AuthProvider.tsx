import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useEffect, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import { getApiUrl } from '../config';
import { createAuthController, type AuthController, type AuthState } from './controller';
import { secureSessionStorage } from './storage';

const AuthContext = createContext<AuthController | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const controller = useMemo(
    () =>
      createAuthController({
        baseUrl: getApiUrl(),
        storage: secureSessionStorage,
        onSessionChange: () => {
          // Cancel in-flight reads, then drop every cached result so the next account never sees the last one's data.
          void queryClient.cancelQueries();
          queryClient.clear();
        },
      }),
    [queryClient],
  );

  useEffect(() => {
    void controller.initialize();
  }, [controller]);

  return <AuthContext.Provider value={controller}>{children}</AuthContext.Provider>;
}

export function useAuthController(): AuthController {
  const controller = useContext(AuthContext);
  if (!controller) throw new Error('useAuthController must be used inside AuthProvider.');
  return controller;
}

export function useAuthState(): AuthState {
  const controller = useAuthController();
  return useSyncExternalStore(controller.subscribe, controller.getState);
}

/** The signed-in user, or null for the moment between sign-out and the route guard unmounting the screen. */
export function useUser() {
  const state = useAuthState();
  return state.status === 'authenticated' ? state.user : null;
}
