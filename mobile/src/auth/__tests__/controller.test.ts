import { QueryClient } from '@tanstack/react-query';
import { fetchDecks, decksKey } from '../../features/decks/api';
import { envelope, fakeFetch, json, memoryStorage, sessionBody, USER } from '../../testing/fakes';
import { areaFor } from '../access';
import { createAuthController } from '../controller';

const { expires_at: _drop, ...ME_USER } = { ...USER, expires_at: '2099-01-01T00:00:00Z' };
const me = (user = USER) => json(200, { ...user, expires_at: '2099-01-01T00:00:00Z' });

function setup(handlers: Parameters<typeof fakeFetch>[0], stored = null as null | { token: string; expiresAt: string }, now = () => Date.parse('2026-12-02T00:00:00Z')) {
  const fake = fakeFetch(handlers);
  const storage = memoryStorage(stored);
  const queryClient = new QueryClient();
  const controller = createAuthController({
    baseUrl: 'https://api.test', storage, fetchImpl: fake.impl, now,
    onSessionChange: () => queryClient.clear(),
  });
  return { controller, storage, queryClient, ...fake };
}

describe('sign in and sign up', () => {
  it('logs in, stores only the session token and shows the user', async () => {
    const { controller, storage, calls } = setup({ 'POST /api/auth/mobile/login': () => json(200, sessionBody('tok-1')) });
    await controller.login({ email: 'learner@example.com', password: 'pw' });
    expect(controller.getState()).toMatchObject({ status: 'authenticated', user: { username: 'learner' } });
    expect(storage.peek()).toEqual({ token: 'tok-1', expiresAt: '2099-01-01T00:00:00Z' });
    expect(calls[0].authorization).toBeNull();
    expect(areaFor(controller.getState())).toBe('app');
  });

  it('keeps the user signed out on bad credentials and stores nothing', async () => {
    const { controller, storage } = setup({ 'POST /api/auth/mobile/login': () => envelope(401, 'Invalid email or password.') });
    await expect(controller.login({ email: 'a@b.c', password: 'x' })).rejects.toMatchObject({ kind: 'auth' });
    expect(storage.peek()).toBeNull();
    expect(controller.getState().status).not.toBe('authenticated');
  });

  it('surfaces rate limits and closed public signup without signing in', async () => {
    const limited = setup({ 'POST /api/auth/mobile/login': () => envelope(429, 'Too many', undefined, { 'Retry-After': '60' }) });
    await expect(limited.controller.login({ email: 'a', password: 'b' })).rejects.toMatchObject({ kind: 'rate_limit' });
    const closed = setup({ 'POST /api/auth/mobile/signup': () => envelope(403, 'Registration is closed.') });
    const input = { display_name: 'A', username: 'a', email: 'a@b.c', password: 'p', confirm_password: 'p' };
    await expect(closed.controller.signup(input)).rejects.toMatchObject({ kind: 'client', status: 403 });
    expect(closed.storage.peek()).toBeNull();
  });

  it('signs up and signs in with the returned session', async () => {
    const { controller, storage } = setup({ 'POST /api/auth/mobile/signup': () => json(201, sessionBody('tok-s')) });
    await controller.signup({ display_name: 'A', username: 'a', email: 'a@b.c', password: 'p', confirm_password: 'p' });
    expect(controller.getState().status).toBe('authenticated');
    expect(storage.peek()?.token).toBe('tok-s');
  });
});

describe('session restore', () => {
  const stored = { token: 'saved', expiresAt: '2099-01-01T00:00:00Z' };

  it('restores and validates a saved session through /me', async () => {
    const { controller, calls } = setup({ 'GET /api/auth/me': () => me() }, stored);
    await controller.initialize();
    expect(controller.getState()).toMatchObject({ status: 'authenticated', user: { id: 1 } });
    expect(calls[0].authorization).toBe('Bearer saved');
  });

  it('starts signed out with no saved session and makes no request', async () => {
    const { controller, calls } = setup({});
    await controller.initialize();
    expect(controller.getState()).toEqual({ status: 'unauthenticated', reason: null });
    expect(calls).toHaveLength(0);
  });

  it('discards a locally expired session without calling the server', async () => {
    const { controller, storage, calls } = setup({}, { token: 'old', expiresAt: '2026-12-01T00:00:00Z' });
    await controller.initialize();
    expect(controller.getState()).toEqual({ status: 'unauthenticated', reason: 'expired' });
    expect(storage.peek()).toBeNull();
    expect(calls).toHaveLength(0);
  });

  it('clears a session the server revoked or expired (401)', async () => {
    const { controller, storage } = setup({ 'GET /api/auth/me': () => envelope(401, 'Authentication required.') }, stored);
    await controller.initialize();
    expect(controller.getState()).toEqual({ status: 'unauthenticated', reason: 'expired' });
    expect(storage.peek()).toBeNull();
    expect(controller.getToken()).toBeNull();
  });

  it('keeps the session on network failure, and validates again on retry', async () => {
    let online = false;
    const { controller, storage } = setup({
      'GET /api/auth/me': () => { if (!online) throw new TypeError('offline'); return me(); },
    }, stored);
    await controller.initialize();
    expect(controller.getState().status).toBe('unreachable');
    expect(areaFor(controller.getState())).toBe('unreachable');
    expect(storage.peek()?.token).toBe('saved');
    online = true;
    await controller.retry();
    expect(controller.getState().status).toBe('authenticated');
  });

  it('keeps the session on server errors and rate limits too', async () => {
    for (const response of [envelope(503, 'down'), envelope(429, 'slow', undefined, { 'Retry-After': '5' })]) {
      const { controller, storage } = setup({ 'GET /api/auth/me': () => response.clone() }, stored);
      await controller.initialize();
      expect(controller.getState().status).toBe('unreachable');
      expect(storage.peek()?.token).toBe('saved');
    }
  });
});

describe('protected navigation', () => {
  it('maps each auth state to exactly one area', () => {
    expect(areaFor({ status: 'initializing' })).toBe('loading');
    expect(areaFor({ status: 'unauthenticated', reason: null })).toBe('auth');
    expect(areaFor({ status: 'unauthenticated', reason: 'expired' })).toBe('auth');
    expect(areaFor({ status: 'authenticated', user: USER, expiresAt: 'x' })).toBe('app');
  });

  it('moves to the sign-in area when an authenticated request is rejected', async () => {
    const { controller } = setup({
      'POST /api/auth/mobile/login': () => json(200, sessionBody('t1')),
      'GET /api/decks': () => envelope(401, 'Authentication required.'),
    });
    await controller.login({ email: 'a', password: 'b' });
    await expect(controller.api.get('/api/decks')).rejects.toMatchObject({ kind: 'auth' });
    await Promise.resolve();
    expect(areaFor(controller.getState())).toBe('auth');
  });
});

describe('logout', () => {
  it('revokes the session on the server and clears local state and caches', async () => {
    const { controller, storage, queryClient, calls } = setup({
      'POST /api/auth/mobile/login': () => json(200, sessionBody('t1')),
      'POST /api/auth/logout': () => json(204),
    });
    await controller.login({ email: 'a', password: 'b' });
    queryClient.setQueryData(decksKey(1), [{ id: 1 }]);
    await expect(controller.logout()).resolves.toEqual({ revoked: true });
    expect(calls.at(-1)).toMatchObject({ method: 'POST', path: '/api/auth/logout', authorization: 'Bearer t1' });
    expect(storage.peek()).toBeNull();
    expect(controller.getToken()).toBeNull();
    expect(queryClient.getQueryData(decksKey(1))).toBeUndefined();
    expect(controller.getState()).toEqual({ status: 'unauthenticated', reason: 'signed_out' });
  });

  it('still signs out on this device when the server cannot be reached, and reports it', async () => {
    const { controller, storage } = setup({
      'POST /api/auth/mobile/login': () => json(200, sessionBody('t1')),
      'POST /api/auth/logout': () => { throw new TypeError('offline'); },
    });
    await controller.login({ email: 'a', password: 'b' });
    await expect(controller.logout()).resolves.toEqual({ revoked: false });
    expect(storage.peek()).toBeNull();
    expect(controller.getState().status).toBe('unauthenticated');
  });

  it('treats an already-revoked session as a successful logout', async () => {
    const { controller } = setup({
      'POST /api/auth/mobile/login': () => json(200, sessionBody('t1')),
      'POST /api/auth/logout': () => envelope(401, 'Authentication required.'),
    });
    await controller.login({ email: 'a', password: 'b' });
    await expect(controller.logout()).resolves.toEqual({ revoked: true });
  });

  it("revokes only this device's token, so another session stays valid", async () => {
    // Model the server: logout deletes exactly the presented token.
    const live = new Set(['web-cookie-session', 'phone-1']);
    const { controller } = setup({
      'POST /api/auth/mobile/login': () => json(200, sessionBody('phone-1')),
      'POST /api/auth/logout': (call) => {
        live.delete(String(call.authorization).replace('Bearer ', ''));
        return json(204);
      },
    });
    await controller.login({ email: 'a', password: 'b' });
    await controller.logout();
    expect([...live]).toEqual(['web-cookie-session']);
  });
});

describe('account switching and cache isolation', () => {
  const other = { ...USER, id: 2, username: 'other', email: 'other@example.com' };

  it('clears cached data when a different account signs in', async () => {
    let next = sessionBody('t1');
    const { controller, queryClient } = setup({ 'POST /api/auth/mobile/login': () => json(200, next) });
    await controller.login({ email: 'a', password: 'b' });
    queryClient.setQueryData(decksKey(1), [{ id: 10, title: 'Private to user 1' }]);
    await controller.logout().catch(() => undefined);
    next = sessionBody('t2', other);
    await controller.login({ email: 'o', password: 'b' });
    expect(queryClient.getQueryData(decksKey(1))).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    expect(controller.getState()).toMatchObject({ user: { id: 2 } });
  });

  it('keys deck queries by user id', () => {
    expect(decksKey(1)).not.toEqual(decksKey(2));
  });

  it('ignores a late response and late 401 from the previous session', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let next = sessionBody('old');
    const { controller, queryClient } = setup({
      'POST /api/auth/mobile/login': () => json(200, next),
      'POST /api/auth/logout': () => json(204),
      'GET /api/decks': async () => { await gate; return envelope(401, 'Authentication required.'); },
    });
    await controller.login({ email: 'a', password: 'b' });
    const pending = fetchDecks(controller.api).catch((e) => e);
    await controller.logout();
    next = sessionBody('new', other);
    await controller.login({ email: 'o', password: 'b' });
    release();
    expect(await pending).toMatchObject({ kind: 'stale' });
    expect(controller.getState()).toMatchObject({ status: 'authenticated', user: { id: 2 } });
    expect(controller.getToken()).toBe('new');
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});

describe('authenticated deck retrieval', () => {
  it('fetches the signed-in account decks with the Bearer token', async () => {
    const decks = [{ id: 3, title: 'Biology', card_count: 12, visibility: 'private', share_token: null, created_at: 'x', updated_at: 'y' }];
    const { controller, calls } = setup({
      'POST /api/auth/mobile/login': () => json(200, sessionBody('t1')),
      'GET /api/decks': () => json(200, decks),
    });
    await controller.login({ email: 'a', password: 'b' });
    await expect(fetchDecks(controller.api)).resolves.toEqual(decks);
    expect(calls.at(-1)?.authorization).toBe('Bearer t1');
  });
});
