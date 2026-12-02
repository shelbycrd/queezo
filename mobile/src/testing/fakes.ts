import type { FetchLike } from '../api/client';
import type { StoredSession, SessionStorage } from '../auth/storage';

export const USER = {
  id: 1, uid: 'u1', username: 'learner', display_name: 'Learner', email: 'learner@example.com',
  email_verified: false, avatar: null,
};

export const json = (status: number, body?: unknown, headers: Record<string, string> = {}) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export const envelope = (status: number, message: string, details?: unknown, headers?: Record<string, string>) =>
  json(status, { error: { message, ...(details ? { details } : {}) } }, headers);

export const sessionBody = (token: string, user = USER, expiresAt = '2099-01-01T00:00:00Z') => ({
  token_type: 'Bearer', session_token: token, expires_at: expiresAt, expires_in: 604800, user,
});

export function memoryStorage(initial: StoredSession | null = null) {
  let value = initial;
  const storage: SessionStorage & { peek: () => StoredSession | null } = {
    load: async () => value,
    save: async (session) => { value = session; },
    clear: async () => { value = null; },
    peek: () => value,
  };
  return storage;
}

export interface Call { method: string; path: string; authorization: string | null; body: unknown }

/** A scripted fetch: handlers are matched on "METHOD /path"; every call is recorded (tokens included, for assertions only). */
export function fakeFetch(handlers: Record<string, (call: Call) => Response | Promise<Response>>) {
  const calls: Call[] = [];
  const impl: FetchLike = async (input, init) => {
    const path = input.replace('https://api.test', '');
    const headers = new Headers(init?.headers);
    const call: Call = {
      method: init?.method ?? 'GET', path, authorization: headers.get('authorization'),
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
    calls.push(call);
    if (init?.signal?.aborted) throw new Error('aborted');
    const handler = handlers[`${call.method} ${path}`];
    if (!handler) throw new Error(`unscripted ${call.method} ${path}`);
    return handler(call);
  };
  return { impl, calls };
}
