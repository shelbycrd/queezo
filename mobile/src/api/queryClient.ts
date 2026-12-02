import { QueryClient } from '@tanstack/react-query';
import { isApiError } from './errors';

/**
 * Reads retry a couple of times on transient failures only. Auth, rate-limit and validation
 * failures are never retried, and mutations are never retried automatically.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failureCount, error) => isApiError(error) && error.transient && failureCount < 2,
        staleTime: 30_000,
        refetchOnReconnect: true,
        refetchOnWindowFocus: true, // Wired to app foreground in useAppLifecycle.
      },
      mutations: { retry: false },
    },
  });
}
