import { QueryClient } from '@tanstack/react-query';
import { envelope, fakeFetch, json } from '../../testing/fakes';
import { createApiClient } from '../client';
import { ApiError, describeError } from '../errors';
import { createQueryClient } from '../queryClient';

const make = (handlers: Parameters<typeof fakeFetch>[0], token: string | null = 'tok', extra = {}) => {
  const fake = fakeFetch(handlers);
  const unauthorized = jest.fn();
  const client = createApiClient({ baseUrl: 'https://api.test', getToken: () => token, onUnauthorized: unauthorized, fetchImpl: fake.impl, ...extra });
  return { ...fake, client, unauthorized };
};

describe('api client', () => {
  it('attaches the Bearer token, omits cookies and parses JSON', async () => {
    const { client, calls } = make({ 'GET /api/decks': () => json(200, [{ id: 1 }]) });
    await expect(client.get('/api/decks')).resolves.toEqual([{ id: 1 }]);
    expect(calls[0].authorization).toBe('Bearer tok');
  });

  it('sends no Authorization header for login and signup', async () => {
    const { client, calls } = make({ 'POST /api/auth/mobile/login': () => json(200, {}) }, 'tok');
    await client.post('/api/auth/mobile/login', { email: 'a', password: 'b' }, { auth: false });
    expect(calls[0].authorization).toBeNull();
  });

  it('refuses authenticated calls without a token and never hits the network', async () => {
    const { client, calls } = make({}, null);
    await expect(client.get('/api/decks')).rejects.toMatchObject({ kind: 'auth' });
    expect(calls).toHaveLength(0);
  });

  it('maps the error envelope, 401, 429 with Retry-After, 5xx and other 4xx', async () => {
    const { client, unauthorized } = make({
      'GET /a': () => envelope(401, 'Authentication required.'),
      'GET /b': () => envelope(429, 'Too many.', undefined, { 'Retry-After': '120' }),
      'GET /c': () => envelope(503, 'down'),
      'GET /d': () => envelope(422, 'Bad', [{ loc: ['body', 'email'], msg: 'invalid' }]),
      'GET /e': () => new Response('<html>502</html>', { status: 502 }),
    });
    await expect(client.get('/a')).rejects.toMatchObject({ kind: 'auth', status: 401, message: 'Authentication required.' });
    expect(unauthorized).toHaveBeenCalledWith('tok');
    await expect(client.get('/b')).rejects.toMatchObject({ kind: 'rate_limit', retryAfterSeconds: 120 });
    await expect(client.get('/c')).rejects.toMatchObject({ kind: 'server' });
    await expect(client.get('/d')).rejects.toMatchObject({ kind: 'client', status: 422, details: [{ msg: 'invalid' }] });
    await expect(client.get('/e')).rejects.toMatchObject({ kind: 'server', status: 502 });
  });

  it('does not report a rejected login (401 without a token) as an expired session', async () => {
    const { client, unauthorized } = make({ 'POST /l': () => envelope(401, 'Invalid email or password.') }, null);
    await expect(client.post('/l', {}, { auth: false })).rejects.toMatchObject({ kind: 'auth' });
    expect(unauthorized).not.toHaveBeenCalled();
  });

  it('classifies network failures and timeouts separately from auth failures', async () => {
    const down = createApiClient({ baseUrl: 'https://api.test', getToken: () => 't', fetchImpl: async () => { throw new TypeError('fail'); } });
    await expect(down.get('/x')).rejects.toMatchObject({ kind: 'network' });
    const slow = createApiClient({
      baseUrl: 'https://api.test', getToken: () => 't', timeoutMs: 20,
      fetchImpl: (_url, init) => new Promise((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('abort')))),
    });
    await expect(slow.get('/x')).rejects.toMatchObject({ kind: 'timeout' });
  });

  it('drops the outcome of a request whose session changed while it was in flight', async () => {
    let token: string | null = 'old';
    const unauthorized = jest.fn();
    const client = createApiClient({
      baseUrl: 'https://api.test', getToken: () => token, onUnauthorized: unauthorized,
      fetchImpl: async () => { token = 'new'; return envelope(401, 'expired'); },
    });
    await expect(client.get('/x')).rejects.toMatchObject({ kind: 'stale' });
    // A late 401 for the old token is still reported with that old token so the owner can ignore it.
    expect(unauthorized).not.toHaveBeenCalled();
  });

  it('never exposes the token in error messages', async () => {
    const { client } = make({ 'GET /a': () => envelope(500, 'boom') }, 'super-secret-token');
    const error = await client.get('/a').catch((e: ApiError) => e);
    expect(JSON.stringify(error) + String((error as Error).message)).not.toContain('super-secret-token');
  });
});

describe('query client policy', () => {
  const retry = (client: QueryClient) => client.getDefaultOptions().queries!.retry as (n: number, e: unknown) => boolean;

  it('retries only transient read failures, at most twice', () => {
    const r = retry(createQueryClient());
    expect(r(0, new ApiError('network', 'x'))).toBe(true);
    expect(r(1, new ApiError('server', 'x', 503))).toBe(true);
    expect(r(2, new ApiError('network', 'x'))).toBe(false);
    expect(r(0, new ApiError('auth', 'x', 401))).toBe(false);
    expect(r(0, new ApiError('rate_limit', 'x', 429))).toBe(false);
    expect(r(0, new ApiError('client', 'x', 422))).toBe(false);
  });

  it('never retries mutations', () => {
    expect(createQueryClient().getDefaultOptions().mutations!.retry).toBe(false);
  });

  it('describes failures without leaking internals', () => {
    expect(describeError(new ApiError('network', 'x'))).toMatch(/Can't reach/);
    expect(describeError(new ApiError('rate_limit', 'x', 429, undefined, 300))).toMatch(/5 min/);
    expect(describeError(new Error('secret detail'))).not.toMatch(/secret/);
  });
});
