import { ApiError } from './errors';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface ApiClientOptions {
  baseUrl: string;
  /** Read at send time, so a request never carries a token from before a sign-out. */
  getToken: () => string | null;
  /** Called only when the token that was actually sent was rejected (401). */
  onUnauthorized?: (rejectedToken: string) => void;
  fetchImpl?: FetchLike;
  timeoutMs?: number;
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Attach the Bearer token. Defaults to true; login and signup pass false. */
  auth?: boolean;
  /** Use this token instead of the stored one (session validation before it is committed). */
  token?: string;
  signal?: AbortSignal;
}

const DEFAULT_TIMEOUT_MS = 15_000;

function retryAfter(response: Response): number | null {
  const seconds = Number(response.headers.get('retry-after'));
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

/** Backend envelope: `{ "error": { "message": string, "details"?: ... } }`. */
async function readEnvelope(response: Response): Promise<{ message: string; details: unknown }> {
  try {
    const body = await response.json();
    const error = body?.error;
    if (error && typeof error.message === 'string') return { message: error.message, details: error.details };
  } catch {
    // Not JSON (for example an nginx error page).
  }
  return { message: `Request failed (${response.status}).`, details: undefined };
}

export function createApiClient(options: ApiClientOptions) {
  const { baseUrl, getToken, onUnauthorized, timeoutMs = DEFAULT_TIMEOUT_MS } = options;
  const fetchImpl: FetchLike = options.fetchImpl ?? ((input, init) => fetch(input, init));

  async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
    const useAuth = opts.auth !== false;
    const explicit = opts.token;
    const token = useAuth ? (explicit ?? getToken()) : null;
    if (useAuth && !token) throw new ApiError('auth', 'You are signed out.', 401);

    const headers: Record<string, string> = { Accept: 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';

    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const onCallerAbort = () => controller.abort();
    if (opts.signal?.aborted) controller.abort();
    else opts.signal?.addEventListener('abort', onCallerAbort);

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${path}`, {
        method: opts.method ?? 'GET',
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        signal: controller.signal,
        credentials: 'omit', // Never mix a stored cookie with the Bearer credential.
      });
    } catch {
      if (timedOut) throw new ApiError('timeout', 'The request timed out.');
      if (opts.signal?.aborted) throw new ApiError('stale', 'The request was cancelled.');
      throw new ApiError('network', 'Network request failed.');
    } finally {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onCallerAbort);
    }

    // The session changed while this request was in flight: its outcome must not touch the new one.
    if (useAuth && explicit === undefined && getToken() !== token) {
      throw new ApiError('stale', 'The session changed during the request.');
    }

    if (response.ok) {
      if (response.status === 204) return undefined as T;
      try {
        return (await response.json()) as T;
      } catch {
        throw new ApiError('server', 'Unexpected response from the server.', response.status);
      }
    }

    const { message, details } = await readEnvelope(response);
    if (response.status === 401) {
      // A rejected login attempt is also a 401, but it carries no session to discard.
      if (token) onUnauthorized?.(token);
      throw new ApiError('auth', message, 401, details);
    }
    if (response.status === 429) throw new ApiError('rate_limit', message, 429, details, retryAfter(response));
    if (response.status >= 500) throw new ApiError('server', message, response.status, details);
    throw new ApiError('client', message, response.status, details);
  }

  return {
    get: <T>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}) =>
      request<T>(path, { ...opts, method: 'GET' }),
    post: <T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}) =>
      request<T>(path, { ...opts, method: 'POST', body }),
    put: <T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}) =>
      request<T>(path, { ...opts, method: 'PUT', body }),
    patch: <T>(path: string, body?: unknown, opts: Omit<RequestOptions, 'method' | 'body'> = {}) =>
      request<T>(path, { ...opts, method: 'PATCH', body }),
    delete: <T = void>(path: string, opts: Omit<RequestOptions, 'method' | 'body'> = {}) =>
      request<T>(path, { ...opts, method: 'DELETE' }),
    /** The configured origin, for building non-JSON URLs (file downloads, static assets). */
    baseUrl,
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;
