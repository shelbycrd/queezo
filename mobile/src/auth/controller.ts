import { createApiClient, type FetchLike } from '../api/client';
import { ApiError, isApiError } from '../api/errors';
import type { LoginInput, MeResponse, MobileSession, SignupInput, User } from '../api/types';
import type { SessionStorage } from './storage';

export type SignedOutReason = 'signed_out' | 'expired';

export type AuthState =
  | { status: 'initializing' }
  | { status: 'unauthenticated'; reason: SignedOutReason | null }
  | { status: 'authenticated'; user: User; expiresAt: string }
  /** The server could not be reached. The stored session is kept and validated again on retry. */
  | { status: 'unreachable'; error: ApiError };

export interface AuthControllerOptions {
  baseUrl: string;
  storage: SessionStorage;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
  now?: () => number;
  /** Fired whenever the account identity changes (sign-in, sign-out, expiry). Clears account-scoped caches. */
  onSessionChange?: () => void;
}

export function createAuthController(options: AuthControllerOptions) {
  const { storage, onSessionChange } = options;
  const now = options.now ?? Date.now;

  let state: AuthState = { status: 'initializing' };
  let token: string | null = null;
  let generation = 0; // Bumped on every identity change; late results from older generations are dropped.
  const listeners = new Set<() => void>();

  const api = createApiClient({
    baseUrl: options.baseUrl,
    getToken: () => token,
    onUnauthorized: (rejected) => handleUnauthorized(rejected),
    fetchImpl: options.fetchImpl,
    timeoutMs: options.timeoutMs,
  });

  function setState(next: AuthState) {
    state = next;
    listeners.forEach((listener) => listener());
  }

  async function endSession(reason: SignedOutReason | null) {
    generation += 1;
    token = null;
    setState({ status: 'unauthenticated', reason });
    onSessionChange?.();
    await storage.clear();
  }

  function handleUnauthorized(rejected: string) {
    // Only the session that was actually rejected may end the current one.
    if (rejected === token) void endSession('expired');
  }

  const expired = (iso: string) => {
    const at = Date.parse(iso);
    return Number.isFinite(at) && at <= now();
  };

  async function validate(myGeneration: number) {
    try {
      const me = await api.get<MeResponse>('/api/auth/me');
      if (myGeneration !== generation) return;
      const { expires_at: expiresAt, ...user } = me;
      setState({ status: 'authenticated', user, expiresAt });
      // Keep the stored expiry aligned with the server; a failed write must not sign the user out.
      await storage.save({ token: token as string, expiresAt }).catch(() => undefined);
    } catch (error) {
      if (myGeneration !== generation) return;
      if (isApiError(error) && error.kind === 'auth') return; // handleUnauthorized already ended the session
      if (isApiError(error) && error.kind === 'stale') return;
      setState({ status: 'unreachable', error: isApiError(error) ? error : new ApiError('network', 'Unavailable.') });
    }
  }

  async function initialize() {
    const myGeneration = ++generation;
    setState({ status: 'initializing' });
    const stored = await storage.load();
    if (myGeneration !== generation) return;
    if (!stored) return endSession(null);
    if (expired(stored.expiresAt)) return endSession('expired');
    token = stored.token;
    await validate(myGeneration);
  }

  /** Retry validating the kept session after a network failure. */
  async function retry() {
    if (state.status !== 'unreachable' || !token) return initialize();
    const myGeneration = ++generation;
    setState({ status: 'initializing' });
    await validate(myGeneration);
  }

  async function commit(session: MobileSession) {
    generation += 1;
    token = session.session_token;
    await storage.save({ token: session.session_token, expiresAt: session.expires_at });
    onSessionChange?.(); // Drop anything cached for a previous account before the new one renders.
    setState({ status: 'authenticated', user: session.user, expiresAt: session.expires_at });
  }

  async function login(input: LoginInput) {
    await commit(await api.post<MobileSession>('/api/auth/mobile/login', input, { auth: false }));
  }

  async function signup(input: SignupInput) {
    await commit(await api.post<MobileSession>('/api/auth/mobile/signup', input, { auth: false }));
  }

  /** Always signs out on this device. `revoked` reports whether the server confirmed deleting the session. */
  async function logout(): Promise<{ revoked: boolean }> {
    const sessionToken = token;
    await endSession('signed_out');
    if (!sessionToken) return { revoked: true };
    try {
      await api.post('/api/auth/logout', undefined, { token: sessionToken });
      return { revoked: true };
    } catch (error) {
      // 401 means the session was already gone, which is the outcome we wanted.
      return { revoked: isApiError(error) && error.kind === 'auth' };
    }
  }

  return {
    api,
    initialize,
    retry,
    login,
    signup,
    logout,
    getState: () => state,
    getToken: () => token,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export type AuthController = ReturnType<typeof createAuthController>;
