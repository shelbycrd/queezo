import type { AuthState } from './controller';

/** Which part of the app the current auth state may show. Used by the root layout's route guards. */
export type Area = 'loading' | 'auth' | 'app' | 'unreachable';

export function areaFor(state: AuthState): Area {
  switch (state.status) {
    case 'initializing':
      return 'loading';
    case 'authenticated':
      return 'app';
    case 'unreachable':
      return 'unreachable';
    default:
      return 'auth';
  }
}
