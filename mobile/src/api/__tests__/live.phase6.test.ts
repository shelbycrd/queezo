/**
 * @jest-environment node
 *
 * Phase 6 live verification WITH OLLAMA: AI distractors, personal and shared Multiple-Choice, server grading,
 * cancel, interrupted-preparation recovery, and Study Room preparation, pause/resume, host handover,
 * reconnection and revocation across app (Bearer) and web (cookie) players. No mocked responses.
 *
 * Needs a FRESH disposable backend named by LIVE_CONTAINER (the test restarts it once), pointed at a running
 * Ollama. Run:
 *   LIVE_API_URL=http://localhost:18765 LIVE_CONTAINER=queezo-p6-live \
 *     npx jest --testPathIgnorePatterns node_modules --testPathPatterns live.phase6 --forceExit
 */
import { execSync } from 'node:child_process';
import http from 'node:http';
import WebSocketClient from 'ws';
import { createApiClient, type FetchLike } from '../client';
import { createLiveSocket } from '../../features/rooms/liveSocket';
import type { RoomView } from '../../features/rooms/logic';
import { randomId } from '../../features/flashcards/logic';
import type { McGrade, McQuestion, McSession } from '../../features/study/multipleChoice';
import type { Deck, MobileSession } from '../types';

const BASE = process.env.LIVE_API_URL ?? '';
const CONTAINER = process.env.LIVE_CONTAINER ?? '';
const run = BASE && CONTAINER ? describe : describe.skip;
const WS_BASE = BASE.replace(/^http/, 'ws');
const CARDS: [string, string][] = [
  ['Capital of France?', 'Paris'], ['Capital of Japan?', 'Tokyo'], ['Capital of Italy?', 'Rome'],
  ['Capital of Egypt?', 'Cairo'], ['Capital of Canada?', 'Ottawa'],
];

function raw(path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string }>((resolve, reject) => {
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
const nodeFetch: FetchLike = async (input, init = {}) => {
  const result = await raw(input, { method: init.method, headers: init.headers as Record<string, string>, body: init.body as string | undefined });
  const headers = new Headers();
  for (const [key, value] of Object.entries(result.headers)) if (typeof value === 'string') headers.set(key, value);
  return new Response(result.status === 204 ? null : result.body, { status: result.status, headers });
};
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
async function until<T>(read: () => Promise<T>, done: (value: T) => boolean, ms: number, label: string) {
  const stop = Date.now() + ms;
  let value = await read();
  while (!done(value)) {
    if (Date.now() > stop) throw new Error(`Timed out waiting for ${label}: ${JSON.stringify(value).slice(0, 300)}`);
    await sleep(500);
    value = await read();
  }
  return value;
}

async function appUser(prefix: string) {
  const suffix = Math.random().toString(36).slice(2, 9);
  const password = `Pw-${randomId()}-Aa1!`;
  const email = `${prefix}_${suffix}@example.com`;
  let token = '';
  const api = createApiClient({ baseUrl: BASE, getToken: () => token, fetchImpl: nodeFetch, timeoutMs: 60_000 });
  const session = await api.post<MobileSession>('/api/auth/mobile/signup', {
    display_name: `${prefix} tester`, username: `${prefix}_${suffix}`, email, password, confirm_password: password,
  }, { auth: false });
  token = session.session_token;
  return { api, username: session.user.username, email, password, token: () => token };
}

async function webSession(email: string, password: string) {
  const login = await raw('/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: BASE }, body: JSON.stringify({ email, password }) });
  expect(login.status).toBe(200);
  const cookie = String(login.headers['set-cookie']?.[0] ?? '').split(';')[0];
  const csrf = JSON.parse(login.body).csrf_token as string;
  return {
    cookie,
    call: async (method: string, path: string, body?: unknown) => {
      const result = await raw(path, { method, headers: { Cookie: cookie, Origin: BASE, 'X-CSRF-Token': csrf, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
      return { status: result.status, json: () => JSON.parse(result.body || 'null') };
    },
  };
}

async function deckWithCards(api: Awaited<ReturnType<typeof appUser>>['api'], visibility: 'private' | 'public' = 'private') {
  const deck = await api.post<Deck>('/api/decks', { title: `World capitals ${randomId().slice(0, 6)}`, visibility });
  for (const [front, back] of CARDS) await api.post(`/api/decks/${deck.id}/cards`, { front, back, front_image: null, back_image: null });
  return (await api.get<Deck>(`/api/decks/${deck.id}`));
}

/** Answer every question the server opens, checking that grading comes only from the server. */
async function playSession(api: Awaited<ReturnType<typeof appUser>>['api'], path: string, { wrongFirst = false } = {}) {
  let session = await api.get<McSession>(path);
  let graded = 0;
  let sawRetry = false;
  while (session.status === 'active' || session.status === 'preparing') {
    const opened = await api.post<{ session: McSession; question: McQuestion | null }>(`${path}/question`);
    session = opened.session;
    if (!opened.question) { await sleep(800); session = await api.get<McSession>(path); continue; }
    const question = opened.question;
    expect(question.options).toHaveLength(4);
    expect(new Set(question.options.map((option) => option.text.toLowerCase())).size).toBe(4);
    expect(JSON.stringify(question)).not.toContain('correct'); // The answer key is never sent before grading.
    let choice = question.options[wrongFirst && graded === 0 ? 3 : 0];
    let result = await api.post<McGrade & { retry?: boolean; question?: McQuestion }>(`${path}/answer`, { question_id: question.id, option_id: choice.id });
    if (result.retry) {
      sawRetry = true;
      expect(result.question?.eliminated_option_id).toBe(choice.id);
      choice = question.options.find((option) => option.id !== choice.id)!;
      result = await api.post(`${path}/answer`, { question_id: question.id, option_id: choice.id });
    }
    expect(result.is_correct).toBe(result.selected_option_id === result.correct_option.id);
    graded++;
    session = result.session;
  }
  return { session, graded, sawRetry };
}

run('Phase 6 live: Ollama distractors, Multiple-Choice and rooms (disposable backend)', () => {
  jest.setTimeout(900_000);
  let ana: Awaited<ReturnType<typeof appUser>>;
  let ben: Awaited<ReturnType<typeof appUser>>;
  let cleo: Awaited<ReturnType<typeof appUser>>;

  beforeAll(async () => {
    ana = await appUser('ana');
    ben = await appUser('ben');
    cleo = await appUser('cleo');
  });

  it('personal Multiple-Choice: Ollama prepares distractors and the server grades every answer', async () => {
    const deck = await deckWithCards(ana.api);
    const started = await ana.api.post<McSession>(`/api/decks/${deck.id}/multiple-choice`);
    const path = `/api/multiple-choice/${started.id}`;
    const ready = await until(() => ana.api.get<McSession>(path), (s) => s.can_start || s.status === 'active' || s.status === 'failed', 600_000, 'preparation');
    expect(ready.status).not.toBe('failed');
    if (ready.can_start && !ready.study_started) await ana.api.post(`${path}/start`);
    // The first pick may be wrong; if the server offers a second attempt, playSession checks the elimination.
    const { session, graded } = await playSession(ana.api, path, { wrongFirst: true });
    expect(session.status).toBe('completed');
    expect(graded).toBe(session.progress.ready);
    expect(session.answered).toBe(graded);
    const history = await ana.api.get<McSession[]>(`/api/decks/${deck.id}/multiple-choice/sessions?limit=1`);
    expect(history[0].id).toBe(started.id);
  });

  it('cancel stops a session; an interrupted preparation recovers after a restart and retry', async () => {
    const deck = await deckWithCards(ana.api);
    const cancelled = await ana.api.post<McSession>(`/api/decks/${deck.id}/multiple-choice`);
    expect((await ana.api.post<McSession>(`/api/multiple-choice/${cancelled.id}/cancel`)).status).toBe('cancelled');
    await expect(ana.api.post(`/api/multiple-choice/${cancelled.id}/question`)).resolves.toMatchObject({ question: null });

    // New cards so nothing is cached, then restart the server mid-preparation.
    const fresh = await ana.api.post<Deck>('/api/decks', { title: `Elements ${randomId().slice(0, 6)}`, visibility: 'private' });
    for (const [front, back] of [['Symbol for gold?', 'Au'], ['Symbol for iron?', 'Fe'], ['Symbol for sodium?', 'Na'], ['Symbol for silver?', 'Ag']]) {
      await ana.api.post(`/api/decks/${fresh.id}/cards`, { front, back, front_image: null, back_image: null });
    }
    const interrupted = await ana.api.post<McSession>(`/api/decks/${fresh.id}/multiple-choice`);
    execSync(`docker restart ${CONTAINER}`, { stdio: 'ignore' });
    await until(() => raw('/api/health').then((r) => r.status).catch(() => 0), (status) => status === 200, 60_000, 'restart');
    const path = `/api/multiple-choice/${interrupted.id}`;
    const after = await until(() => ana.api.get<McSession>(path), (s) => s.status !== 'preparing' || s.can_start, 120_000, 'recovery');
    if (after.status === 'failed') {
      expect(after.failures.some((item) => item.reason === 'interrupted' || item.reason === 'preparation_timeout')).toBe(true);
      await ana.api.post(`${path}/retry`);
    }
    const ready = await until(() => ana.api.get<McSession>(path), (s) => s.can_start || s.status === 'active' || s.status === 'completed', 600_000, 'retried preparation');
    if (ready.can_start && !ready.study_started) await ana.api.post(`${path}/start`);
    const { session } = await playSession(ana.api, path);
    expect(session.status).toBe('completed');
  });

  it('shared-deck Multiple-Choice for another account, graded on the server', async () => {
    const deck = await deckWithCards(ana.api, 'public');
    const started = await ben.api.post<McSession>(`/api/shared/decks/${deck.share_token}/multiple-choice`);
    expect(started.shared).toBe(true);
    expect(started.deck_id).toBeNull(); // The shared session never reveals the owner's deck ID.
    const path = `/api/multiple-choice/${started.id}`;
    const ready = await until(() => ben.api.get<McSession>(path), (s) => s.can_start || s.status === 'active' || s.status === 'failed', 600_000, 'shared preparation');
    expect(ready.status).not.toBe('failed');
    if (ready.can_start && !ready.study_started) await ben.api.post(`${path}/start`);
    const { session } = await playSession(ben.api, path);
    expect(session.status).toBe('completed');
    await expect(ana.api.get(path)).rejects.toMatchObject({ status: 404 }); // Account isolation.
  });

  it('rooms: Ollama preparation, pause/resume, reconnection, host handover and revocation across app and web', async () => {
    for (const [from, to] of [[ana, ben], [ana, cleo], [ben, cleo]] as const) {
      await from.api.post('/api/friends/requests', { username: to.username });
      await to.api.post(`/api/friends/requests/${from.username}/respond`, { decision: 'accept' });
    }
    const deck = await deckWithCards(ana.api);
    const web = await webSession(cleo.email, cleo.password);
    const room = await ana.api.post<{ id: string; code: string }>('/api/rooms', { username: ben.username });
    const path = `/api/rooms/${room.id}`;
    await ana.api.post(`${path}/invite`, { username: cleo.username });
    await ben.api.post(`${path}/invitation`, { accept: true });
    expect((await web.call('POST', `${path}/invitation`, { accept: true })).status).toBe(204);

    const views: Record<string, RoomView[]> = { ana: [], ben: [] };
    const live = (name: 'ana' | 'ben', user: typeof ana) => createLiveSocket<RoomView>({
      baseUrl: BASE, path: `${path}/live`,
      ticket: () => user.api.post<{ ticket: string }>('/api/rooms/live-ticket', { room_id: room.id }).then((r) => r.ticket),
      onSnapshot: (view) => views[name].push(view),
      createSocket: (url, origin) => new WebSocketClient(url, { headers: { Origin: origin } }) as never,
    });
    const anaLive = live('ana', ana);
    const benLive = live('ben', ben);
    anaLive.resume();
    benLive.resume();
    const cleoSocket = new WebSocketClient(`${WS_BASE}${path}/live`, { headers: { Cookie: web.cookie, Origin: BASE } });
    await until(async () => views.ana.length * views.ben.length, (n) => n > 0, 15_000, 'room sockets');

    const current = await ana.api.get<RoomView>(path);
    await ana.api.patch(`${path}/settings`, { deck_id: deck.id, mode: 'collaborative', seconds: 30, expected_revision: current.settings_revision });
    await ben.api.post(`${path}/ready`, { ready: true });
    expect((await web.call('POST', `${path}/ready`, { ready: true })).status).toBe(204);
    await until(() => ana.api.get<RoomView>(path), (view) => view.readiness_blocker === null, 20_000, 'readiness');
    await ana.api.post(`${path}/start`);

    // Question 1: everyone answers; the server reveals; the host pauses and resumes the review.
    const question = await until(() => ben.api.get<RoomView>(path), (view) => view.phase === 'question', 600_000, 'room question (Ollama)');
    const answer = { session_id: question.session!.id, position: question.session!.position, option_id: question.question!.options[0].id };
    await ana.api.post(`${path}/answer`, answer);
    await ben.api.post(`${path}/answer`, answer);
    expect((await web.call('POST', `${path}/answer`, answer)).status).toBe(204);
    const reveal = await until(() => ana.api.get<RoomView>(path), (view) => view.phase === 'reveal', 60_000, 'reveal');
    expect(reveal.question?.correct_id).toBeTruthy();
    expect(reveal.question?.responses).toHaveLength(3);
    const review = { session_id: reveal.session!.id, position: reveal.session!.position };
    await expect(ben.api.post(`${path}/pause`, { ...review, paused: true })).rejects.toMatchObject({ status: 403 });
    await ana.api.post(`${path}/pause`, { ...review, paused: true });
    const paused = await until(() => web.call('GET', path).then((r) => r.json() as RoomView), (view) => view.session?.paused === true, 10_000, 'pause');
    expect(paused.session?.deadline).toBeNull();
    await sleep(2000);
    expect((await ben.api.get<RoomView>(path)).phase).toBe('reveal'); // Paused review does not advance.
    await ana.api.post(`${path}/pause`, { ...review, paused: false });
    expect((await until(() => ben.api.get<RoomView>(path), (view) => !view.session?.paused, 10_000, 'resume')).session?.deadline).toBeTruthy();

    // Reconnection: Ben's app goes to the background and returns; the snapshot continues the same session.
    benLive.pause();
    const before = views.ben.length;
    benLive.resume();
    await until(async () => views.ben.length, (n) => n > before, 15_000, 'reconnect');
    expect(views.ben.at(-1)?.session?.id).toBe(review.session_id);

    // Host handover: Ana leaves; Ben (the earliest remaining member) becomes host and keeps the session.
    await ana.api.post(`${path}/leave`, { action: 'leave' });
    anaLive.stop();
    const handed = await until(() => ben.api.get<RoomView>(path), (view) => view.is_host, 20_000, 'handover');
    expect(handed.session?.id).toBe(review.session_id);
    expect(handed.participants.map((person) => person.username).sort()).toEqual([ben.username, cleo.username].sort());
    await expect(ana.api.get(path)).rejects.toMatchObject({ status: 404 });

    // Revocation: Ben signs out; his socket ends and the new host role eventually passes to Cleo after grace.
    await ben.api.post('/api/auth/logout');
    await until(async () => benLive.status, (status) => status !== 'live', 15_000, 'revoked socket');
    await expect(ben.api.get(path)).rejects.toMatchObject({ status: 401 });
    benLive.stop();
    cleoSocket.close();
  });
});
