/**
 * @jest-environment node
 *
 * Phase 5 live integration test: profiles, achievements, friends, community decks, WebSocket tickets and a
 * Study Room shared by two app (Bearer) players and one web (cookie) player. DISPOSABLE backend only.
 * Excluded from `npm test`. Start a FRESH disposable backend for every run (sign-up and friend-request
 * throttles persist in its database), then run:
 *   LIVE_API_URL=http://localhost:18765 npx jest --testPathIgnorePatterns node_modules --testPathPatterns live.phase5 --forceExit
 * (--forceExit: a closed `ws` client can keep Node's event loop alive briefly after the tests finish.)
 * Synthetic accounts use random passwords that are never printed.
 */
import http from 'node:http';
import WebSocketClient from 'ws';
import { createApiClient, type FetchLike } from '../client';
import { createLiveSocket } from '../../features/rooms/liveSocket';
import type { RoomOverview, RoomView } from '../../features/rooms/logic';
import type { FriendsList, Profile, SharedDeck } from '../../features/social/api';
import { randomId } from '../../features/flashcards/logic';
import type { Deck, MobileSession } from '../types';

const BASE = process.env.LIVE_API_URL ?? '';
const run = BASE ? describe : describe.skip;
const WS_BASE = BASE.replace(/^http/, 'ws');

interface Raw { status: number; headers: http.IncomingHttpHeaders; body: string }
function raw(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}): Promise<Raw> {
  return new Promise((resolve, reject) => {
    const request = http.request(new URL(path, BASE), { method: init.method ?? 'GET', headers: init.headers }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk) => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    request.on('error', reject);
    if (init.body) request.write(init.body);
    request.end();
  });
}

/** jest-expo replaces global fetch with a mock, so talk HTTP directly. */
const nodeFetch: FetchLike = async (input, init = {}) => {
  const result = await raw(input, { method: init.method, headers: init.headers as Record<string, string>, body: init.body as string | undefined });
  const headers = new Headers();
  for (const [key, value] of Object.entries(result.headers)) if (typeof value === 'string') headers.set(key, value);
  return new Response(result.status === 204 ? null : result.body, { status: result.status, headers });
};

async function appUser(prefix: string) {
  const suffix = Math.random().toString(36).slice(2, 9);
  const password = `Pw-${randomId()}-Aa1!`;
  const email = `${prefix}_${suffix}@example.com`;
  let token = '';
  const api = createApiClient({ baseUrl: BASE, getToken: () => token, fetchImpl: nodeFetch });
  const session = await api.post<MobileSession>('/api/auth/mobile/signup', {
    display_name: `${prefix} tester`, username: `${prefix}_${suffix}`, email, password, confirm_password: password,
  }, { auth: false });
  token = session.session_token;
  return { api, username: session.user.username, email, password, token: () => token, setToken: (value: string) => { token = value; } };
}

/** A browser-style client: cookie session, trusted Origin and CSRF header, as the website sends. */
async function webSession(email: string, password: string) {
  const login = await raw('/api/auth/login', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ email, password }),
  });
  expect(login.status).toBe(200);
  const cookie = String(login.headers['set-cookie']?.[0] ?? '').split(';')[0];
  const csrf = JSON.parse(login.body).csrf_token as string;
  const call = async (method: string, path: string, body?: unknown) => {
    const result = await raw(path, { method, headers: { Cookie: cookie, Origin: BASE, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: result.status, json: () => JSON.parse(result.body || 'null') };
  };
  return { cookie, call };
}

function openSocket(url: string, headers: Record<string, string> = {}) {
  return new Promise<{ socket: WebSocketClient; messages: unknown[]; closed: Promise<number> }>((resolve, reject) => {
    const socket = new WebSocketClient(url, { headers });
    const messages: unknown[] = [];
    const closed = new Promise<number>((done) => socket.on('close', (code) => done(code)));
    socket.on('message', (data) => messages.push(JSON.parse(String(data))));
    socket.on('open', () => resolve({ socket, messages, closed }));
    socket.on('unexpected-response', (_request, response) => reject(new Error(`HTTP ${response.statusCode}`)));
    socket.on('error', reject);
  });
}

/** A refused handshake: the server closes before accepting, which a real client sees as HTTP 403. */
async function refused(url: string, headers: Record<string, string> = {}) {
  try {
    const { closed } = await openSocket(url, headers);
    return (await closed) === 1008;
  } catch (error) {
    return String((error as Error).message) === 'HTTP 403';
  }
}

async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, ms = 20_000) {
  const stop = Date.now() + ms;
  let value = await read();
  while (!done(value) && Date.now() < stop) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    value = await read();
  }
  if (!done(value)) throw new Error(`Timed out waiting for live state after ${ms} ms`);
  return value;
}

run('Phase 5 live: social, community, tickets and cross-platform rooms (disposable backend)', () => {
  jest.setTimeout(180_000);
  let ana: Awaited<ReturnType<typeof appUser>>;
  let ben: Awaited<ReturnType<typeof appUser>>;
  let cleo: Awaited<ReturnType<typeof appUser>>;

  beforeAll(async () => {
    ana = await appUser('ana');
    ben = await appUser('ben');
    cleo = await appUser('cleo'); // Later plays from a browser session.
  });

  it('profiles: edit, visibility, search and limits', async () => {
    const me = await ana.api.get<Profile>('/api/profiles/me');
    expect(me.is_owner).toBe(true);
    const interests = (me.interests ?? []).slice(0, 2);
    const updated = await ana.api.patch<Profile>('/api/profiles/me', { bio: 'Biology major', interest_tags: interests, avatar: 'fox', visibility: 'unlisted' });
    expect([updated.bio, updated.interest_tags, updated.avatar, updated.visibility]).toEqual(['Biology major', interests, 'fox', 'unlisted']);
    expect(updated.avatar_changes_remaining).toBe(9);
    await expect(ana.api.patch('/api/profiles/me', { interest_tags: ['Not an interest'] })).rejects.toMatchObject({ status: 422 });
    const hidden = await ben.api.get<{ username: string }[]>(`/api/profiles/search?q=${ana.username}`);
    expect(hidden).toEqual([]); // Unlisted stays out of search…
    const visible = await ben.api.get<Profile>(`/api/profiles/users/${ana.username}`);
    expect([visible.bio, visible.friendship, visible.is_owner]).toEqual(['Biology major', 'none', false]); // …but opens by link.
    expect(visible.visibility).toBeUndefined(); // Owner-only fields are not sent to visitors.
    await ana.api.patch('/api/profiles/me', { visibility: 'public' });
    expect((await ben.api.get<{ username: string }[]>(`/api/profiles/search?q=${ana.username}`)).map((p) => p.username)).toEqual([ana.username]);
    await ana.api.patch('/api/profiles/me', { visibility: 'private' });
    await expect(ben.api.get(`/api/profiles/users/${ana.username}`)).rejects.toMatchObject({ status: 404 });
    await ana.api.patch('/api/profiles/me', { visibility: 'public' });
    await expect(ben.api.post(`/api/profiles/users/${ben.username}/reports`, { reason: 'spam', explanation: '' })).rejects.toMatchObject({ status: 422 });
    await ben.api.post(`/api/profiles/users/${ana.username}/reports`, { reason: 'other', explanation: 'synthetic test report' });
    await expect(ben.api.post(`/api/profiles/users/${ana.username}/reports`, { reason: 'other', explanation: '' })).rejects.toMatchObject({ status: 429 });
  });

  it('friends: request, accept, decline, presence and removal', async () => {
    await ana.api.post('/api/friends/requests', { username: ben.username });
    expect((await ana.api.get<FriendsList>('/api/friends')).outgoing.map((p) => p.username)).toEqual([ben.username]);
    expect((await ben.api.get<FriendsList>('/api/friends')).incoming.map((p) => p.username)).toEqual([ana.username]);
    await expect(ben.api.post('/api/friends/requests', { username: ana.username })).rejects.toMatchObject({ status: 409 });
    await ben.api.post(`/api/friends/requests/${ana.username}/respond`, { decision: 'accept' });
    await ana.api.post('/api/friends/requests', { username: cleo.username });
    await cleo.api.post(`/api/friends/requests/${ana.username}/respond`, { decision: 'decline' });
    expect((await ana.api.get<FriendsList>('/api/friends')).outgoing).toEqual([]);
    await ana.api.post('/api/friends/presence');
    const benView = await ben.api.get<FriendsList>('/api/friends');
    expect(benView.friends.map((f) => [f.username, f.online])).toEqual([[ana.username, true]]);
    expect((await ben.api.get<Profile>(`/api/profiles/users/${ana.username}`)).friendship).toBe('friends');
    await ben.api.delete(`/api/friends/${ana.username}`);
    await expect(ben.api.delete(`/api/friends/${ana.username}`)).rejects.toMatchObject({ status: 404 });
    // Re-friend for the room tests, and befriend cleo (accepted this time).
    // The same sender is throttled per pair, so Ben sends the new request this time.
    await expect(ana.api.post('/api/friends/requests', { username: ben.username })).rejects.toMatchObject({ status: 429 });
    await ben.api.post('/api/friends/requests', { username: ana.username });
    await ana.api.post(`/api/friends/requests/${ben.username}/respond`, { decision: 'accept' });
    await cleo.api.post('/api/friends/requests', { username: ana.username });
    await ana.api.post(`/api/friends/requests/${cleo.username}/respond`, { decision: 'accept' });
    expect((await ana.api.get<FriendsList>('/api/friends')).friends).toHaveLength(2);
  });

  it('achievements: server-awarded progress for owners, unlocked-only for visitors', async () => {
    const before = (await ana.api.get<Profile>('/api/profiles/me')).achievements.find((item) => item.key === 'deck_master');
    await ana.api.post<Deck>('/api/decks', { title: 'Progress deck', visibility: 'private' });
    const after = (await ana.api.get<Profile>('/api/profiles/me')).achievements.find((item) => item.key === 'deck_master');
    expect(after?.progress).toBe((before?.progress ?? 0) + 1);
    expect(after?.goal).toBe(10);
    const visitor = await ben.api.get<Profile>(`/api/profiles/users/${ana.username}`);
    expect(visitor.achievements.every((item) => item.unlocked && item.goal === undefined)).toBe(true);
  });

  it('community: public discovery, shared view, copy, shared Multiple-Choice and isolation', async () => {
    const deck = await ana.api.post<Deck>('/api/decks', { title: `Cell Biology ${randomId().slice(0, 6)}`, visibility: 'private' });
    for (const [front, back] of [['Powerhouse?', 'Mitochondria'], ['Protein maker?', 'Ribosome'], ['Control centre?', 'Nucleus'], ['Packaging?', 'Golgi apparatus']]) {
      await ana.api.post(`/api/decks/${deck.id}/cards`, { front, back, front_image: null, back_image: null });
    }
    await expect(ben.api.get(`/api/decks/${deck.id}`)).rejects.toMatchObject({ status: 404 }); // Private by default.
    const shared = await ana.api.patch<Deck>(`/api/decks/${deck.id}`, { visibility: 'public' });
    const found = await ben.api.get<SharedDeck[]>(`/api/community/decks?q=${encodeURIComponent(deck.title)}`);
    expect(found.map((item) => item.share_token)).toEqual([shared.share_token]);
    const view = await ben.api.get<SharedDeck>(`/api/shared/decks/${shared.share_token}`);
    expect(view.cards).toHaveLength(4);
    expect(JSON.stringify(view)).not.toContain('"id"'); // No owner or card IDs leak.
    const copy = await ben.api.post<Deck>(`/api/shared/decks/${shared.share_token}/copy`);
    expect([copy.visibility, copy.card_count]).toEqual(['private', 4]);
    const session = await ben.api.post<{ id: string; shared?: boolean }>(`/api/shared/decks/${shared.share_token}/multiple-choice`);
    expect(session.shared).toBe(true);
    expect((await ben.api.post<{ status: string }>(`/api/multiple-choice/${session.id}/cancel`)).status).toBe('cancelled');
    await ana.api.patch(`/api/decks/${deck.id}`, { visibility: 'private' });
    await expect(ben.api.get(`/api/shared/decks/${shared.share_token}`)).rejects.toMatchObject({ status: 404 });
    await ana.api.patch(`/api/decks/${deck.id}`, { visibility: 'public' });
  });

  it('WebSocket tickets: issued only to app sessions, single-use, scoped and never the session token', async () => {
    const browser = await webSession(cleo.email, cleo.password);
    expect((await browser.call('POST', '/api/rooms/live-ticket', {})).status).toBe(403);
    const { ticket } = await ana.api.post<{ ticket: string }>('/api/rooms/live-ticket', {});
    const notifications = `${WS_BASE}/api/rooms/notifications/live`;
    const first = await openSocket(`${notifications}?ticket=${ticket}`);
    await until(async () => first.messages.length, (count) => count > 0, 5000);
    expect((first.messages[0] as RoomOverview).invites).toEqual([]);
    first.socket.close();
    expect(await refused(`${notifications}?ticket=${ticket}`)).toBe(true); // replay
    expect(await refused(`${notifications}?ticket=${ana.token()}`)).toBe(true); // session token in URL
    expect(await refused(notifications)).toBe(true);
    const { ticket: other } = await ana.api.post<{ ticket: string }>('/api/rooms/live-ticket', {});
    expect(await refused(`${notifications}?ticket=${other}`, { Origin: 'https://attacker.example' })).toBe(true);
    const { ticket: valid } = await ana.api.post<{ ticket: string }>('/api/rooms/live-ticket', {});
    const trusted = await openSocket(`${notifications}?ticket=${valid}`, { Origin: BASE }); // A trusted Origin is fine.
    await until(async () => trusted.messages.length, (count) => count > 0, 5000);
    expect(trusted.messages.length).toBeGreaterThan(0);
    trusted.socket.close();
  });

  it('a Study Room shared by two app players and one web player, with reconnect and revocation', async () => {
    const browser = await webSession(cleo.email, cleo.password);
    // Ana (app) hosts by inviting Ben (app); Cleo (web) is invited too.
    const room = await ana.api.post<{ id: string; code: string }>('/api/rooms', { username: ben.username });
    const path = `/api/rooms/${room.id}`;
    await expect(cleo.api.get(path)).rejects.toMatchObject({ status: 404 }); // Not a member yet.
    await expect(cleo.api.post('/api/rooms/live-ticket', { room_id: room.id })).rejects.toMatchObject({ status: 404 });
    await ana.api.post(`${path}/invite`, { username: cleo.username });
    await ben.api.post(`${path}/invitation`, { accept: true });
    expect((await browser.call('POST', `${path}/invitation`, { accept: true })).status).toBe(204);
    expect((await ana.api.get<{ id: string }>(`/api/rooms/resolve/${room.code}`)).id).toBe(room.id);

    // Ana connects through the real mobile client; Ben through a raw ticket socket; Cleo with the web cookie.
    const anaViews: RoomView[] = [];
    const anaLive = createLiveSocket<RoomView>({
      baseUrl: BASE, path: `${path}/live`,
      ticket: () => ana.api.post<{ ticket: string }>('/api/rooms/live-ticket', { room_id: room.id }).then((r) => r.ticket),
      onSnapshot: (view) => anaViews.push(view),
      createSocket: (url, origin) => new WebSocketClient(url, { headers: { Origin: origin } }) as never,
    });
    anaLive.resume();
    const benTicket = (await ben.api.post<{ ticket: string }>('/api/rooms/live-ticket', { room_id: room.id })).ticket;
    const ben1 = await openSocket(`${WS_BASE}${path}/live?ticket=${benTicket}`);
    const cleoLive = await openSocket(`${WS_BASE}${path}/live`, { Cookie: browser.cookie, Origin: BASE });
    await until(async () => anaViews.length, (count) => count > 0, 8000);
    expect(anaViews[0].is_host).toBe(true);

    const decks = await ana.api.get<{ id: number; title: string; card_count: number }[]>(`${path}/decks`);
    const deckId = decks.find((deck) => deck.title.startsWith('Cell Biology'))!.id;
    const current = await ana.api.get<RoomView>(path);
    await ana.api.patch(`${path}/settings`, { deck_id: deckId, mode: 'challenge', seconds: 15, expected_revision: current.settings_revision });
    await expect(ben.api.patch(`${path}/settings`, { deck_id: deckId, mode: 'collaborative', seconds: 15 })).rejects.toMatchObject({ status: 403 });
    await ben.api.post(`${path}/ready`, { ready: true });
    expect((await browser.call('POST', `${path}/ready`, { ready: true })).status).toBe(204);
    await expect(ben.api.post(`${path}/start`)).rejects.toMatchObject({ status: 403 });
    const lobby = await until(() => ana.api.get<RoomView>(path), (view) => view.readiness_blocker === null);
    expect(lobby.participants.every((person) => person.connected)).toBe(true); // Ticket sockets count as connected.
    await ana.api.post(`${path}/start`);

    const playing = await until(() => ben.api.get<RoomView>(path), (view) => ['question', 'results'].includes(view.phase), 60_000);
    if (playing.phase === 'question') {
      const answer = { session_id: playing.session!.id, position: playing.session!.position, option_id: playing.question!.options[0].id };
      await ben.api.post(`${path}/answer`, answer);
      expect((await browser.call('POST', `${path}/answer`, answer)).status).toBe(204);
      await ben.api.post(`${path}/answer`, answer); // Repeating the same choice is an idempotent retry…
      const changed = { ...answer, option_id: playing.question!.options[1].id };
      await expect(ben.api.post(`${path}/answer`, changed)).rejects.toMatchObject({ status: 409 }); // …a different one is refused.
      const shown = await until(() => browser.call('GET', path).then((r) => r.json() as RoomView), (view) => view.phase !== 'question' || view.session?.position !== answer.position);
      expect(shown.session?.id).toBe(answer.session_id); // All platforms see the same server session.
    }
    const sessionId = (await ana.api.get<RoomView>(path)).session?.id;
    expect(sessionId).toBeTruthy();

    // Chat from the app reaches the web player.
    await ben.api.post(`${path}/chat`, { text: 'hello from the app' });
    const chat = await until(() => browser.call('GET', path).then((r) => r.json() as RoomView), (view) => view.chat?.some((m) => m.text === 'hello from the app') ?? false);
    expect(chat.chat?.at(-1)?.text).toBe('hello from the app');

    // Reconnect: the mobile client pauses (background) and resumes with a fresh ticket.
    anaLive.pause();
    const before = anaViews.length;
    anaLive.resume();
    anaLive.resume(); // A duplicate active event must not create a competing connection.
    await until(async () => anaViews.length, (count) => count > before, 8000);
    expect(anaViews[before].session?.id).toBe(sessionId);
    expect(anaViews.at(-1)?.session?.id).toBe(sessionId);

    // Revocation: Ben signs out; his open socket is closed by the server.
    await ben.api.post('/api/auth/logout');
    expect(await ben1.closed).toBe(1008);

    anaLive.stop();
    cleoLive.socket.close();
    await ana.api.post(`${path}/leave`, { action: 'end' });
    await expect(ana.api.get(path)).rejects.toMatchObject({ status: 404 });
  });

  it('password change ends every session', async () => {
    const dana = await appUser('dana');
    const replacement = `New-${randomId()}-Aa1!`;
    await dana.api.post('/api/auth/password', { current_password: dana.password, new_password: replacement, confirm_password: replacement });
    await expect(dana.api.get('/api/auth/me')).rejects.toMatchObject({ status: 401 });
  });
});
