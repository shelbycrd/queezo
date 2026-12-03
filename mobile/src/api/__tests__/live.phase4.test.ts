/**
 * @jest-environment node
 *
 * Live smoke test for the main Phase 4 write paths of each tool, against a DISPOSABLE backend only.
 * Multiple-Choice answering needs Ollama and is covered by unit tests, not here.
 * Excluded from `npm test` by the "/live." ignore pattern. Run it explicitly:
 *   LIVE_API_URL=http://localhost:18765 LIVE_GWA_URL=http://localhost:18766 \
 *     npx jest --testPathIgnorePatterns node_modules --testPathPatterns live.phase4
 * It creates a synthetic account with a random password that is never printed.
 */
import http from 'node:http';
import { createApiClient, type FetchLike } from '../client';
import { expandRows, type ScheduleSnapshot, type SavedSchedule } from '../../features/schedule/logic';
import { deadlineQuery, localDateKey, type Deadline, type DeadlinePage } from '../../features/deadlines/logic';
import { parseCardImport, photoDataUrl, randomId, type Card } from '../../features/flashcards/logic';
import { requestBody, type GwaSummary } from '../../features/gwa/logic';
import type { Deck, MobileSession } from '../types';

const BASE = process.env.LIVE_API_URL;
const GWA = process.env.LIVE_GWA_URL ?? BASE;
const run = BASE ? describe : describe.skip;

/** jest-expo replaces global fetch with a mock, so talk HTTP directly. Plain-HTTP loopback only. */
const nodeFetch: FetchLike = (input, init = {}) => new Promise((resolve, reject) => {
  const url = new URL(input);
  const request = http.request(url, { method: init.method ?? 'GET', headers: init.headers as Record<string, string> }, (response) => {
    const chunks: Buffer[] = [];
    response.on('data', (chunk) => chunks.push(chunk));
    response.on('end', () => {
      const headers = new Headers();
      for (const [key, value] of Object.entries(response.headers)) if (typeof value === 'string') headers.set(key, value);
      const status = response.statusCode ?? 0;
      resolve(new Response(status === 204 ? null : Buffer.concat(chunks).toString('utf8'), { status, headers }));
    });
  });
  request.on('error', reject);
  if (typeof init.body === 'string') request.write(init.body);
  request.end();
});
const PNG_1X1 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

run('Phase 4 live smoke (disposable backend)', () => {
  jest.setTimeout(120_000);
  let token = '';
  const api = createApiClient({ baseUrl: BASE ?? '', getToken: () => token, fetchImpl: nodeFetch });
  const gwa = createApiClient({ baseUrl: GWA ?? '', getToken: () => token, fetchImpl: nodeFetch });

  beforeAll(async () => {
    const suffix = Math.random().toString(36).slice(2, 10);
    const password = `Pw-${randomId()}-Aa1!`;
    const session = await api.post<MobileSession>('/api/auth/mobile/signup', {
      display_name: 'Phase Four', username: `p4_${suffix}`, email: `p4_${suffix}@example.com`, password, confirm_password: password,
    }, { auth: false });
    token = session.session_token;
  });

  it('decks, cards, photos, import, bulk move and delete', async () => {
    const deckA = await api.post<Deck>('/api/decks', { title: 'Biology', visibility: 'private' });
    const deckB = await api.post<Deck>('/api/decks', { title: 'Chemistry', visibility: 'private' });
    const photo = photoDataUrl(PNG_1X1, 1, 1);
    const card = await api.post<Card>(`/api/decks/${deckA.id}/cards`, { front: 'Cell powerhouse?', back: 'Mitochondria', front_image: photo, back_image: null });
    expect(card.front_image).toBe(photo);
    const edited = await api.patch<Card>(`/api/cards/${card.id}`, { back: 'The mitochondria' });
    expect(edited.back).toBe('The mitochondria');

    const parsed = parseCardImport(JSON.stringify({ cards: [{ front: 'DNA?', back: 'Deoxyribonucleic acid' }, { front: 'RNA?', back: 'Ribonucleic acid' }] }));
    expect(parsed.errors).toEqual([]);
    const importId = randomId();
    const imported = await api.post<{ imported: number; cards: Card[] }>(`/api/decks/${deckA.id}/cards/import`, { import_id: importId, cards: parsed.cards });
    expect(imported.imported).toBe(2);
    await expect(api.post(`/api/decks/${deckA.id}/cards/import`, { import_id: importId, cards: parsed.cards })).rejects.toMatchObject({ status: 409 });

    const moved = await api.post<{ moved: number }>('/api/cards/bulk/move', { card_ids: [imported.cards[1].id], target_deck_id: deckB.id });
    expect(moved.moved).toBe(1);
    const renamed = await api.patch<Deck>(`/api/decks/${deckB.id}`, { title: 'Organic Chemistry', visibility: 'unlisted' });
    expect(renamed.share_token).toBeTruthy();
    const deleted = await api.post<{ deleted: number }>('/api/cards/bulk/delete', { card_ids: [imported.cards[1].id] });
    expect(deleted.deleted).toBe(1);
    const extra = await api.post<Card>(`/api/decks/${deckA.id}/cards`, { front: 'Temporary', back: 'Card', front_image: null, back_image: null });
    await api.delete(`/api/cards/${extra.id}`);
    await expect(api.get(`/api/cards/${extra.id}`)).rejects.toMatchObject({ status: 404 });
    const cards = await api.get<Card[]>(`/api/decks/${deckA.id}/cards`);
    expect(cards).toHaveLength(2);
    const stats = await api.get<{ deck_count: number; card_count: number }>('/api/dashboard');
    expect(stats).toEqual({ deck_count: 2, card_count: 2 });
    await api.delete(`/api/decks/${deckB.id}`);
  });

  it('classic study runs to completion with server grading', async () => {
    const [deck] = await api.get<Deck[]>('/api/decks');
    let state = await api.post<any>(`/api/decks/${deck.id}/study`);
    for (let step = 0; state.status === 'active' && step < 40; step++) {
      const body = { presentation_number: state.presentation_number, presentation_token: state.presentation_token };
      expect(state.current_card.back).toBeUndefined(); // The answer is withheld until reveal.
      state = await api.post(`/api/study/${state.id}/reveal`, body);
      expect(state.current_card.back).toBeTruthy();
      state = await api.post(`/api/study/${state.id}/rate`, { ...body, difficulty: 'easy' });
    }
    expect(state.status).toBe('completed');
    const summary = await api.get<any>(`/api/study/${state.id}/summary`);
    expect(summary.total_reviews).toBeGreaterThanOrEqual(2);
    const history = await api.get<any[]>(`/api/decks/${deck.id}/sessions?limit=1`);
    expect(history[0].session_id).toBe(state.id);
    const activity = await api.get<{ study_streak: number; active_today: boolean }>('/api/dashboard/activity');
    expect(activity.active_today).toBe(true);
    const second = await api.post<any>(`/api/decks/${deck.id}/study`);
    const exited = await api.post<any>(`/api/study/${second.id}/exit`);
    expect([exited.status, exited.current_card]).toEqual(['exited', null]);
    expect((await api.get<any>(`/api/study/${second.id}/summary`)).status).toBe('exited');
  });

  it('multiple-choice session starts, reports status and cancels', async () => {
    const [deck] = await api.get<Deck[]>('/api/decks');
    const session = await api.post<any>(`/api/decks/${deck.id}/multiple-choice`, { scope: 'question', seconds: 30 });
    expect(session.id).toHaveLength(36);
    const status = await api.get<any>(`/api/multiple-choice/${session.id}`);
    expect(['preparing', 'failed', 'active']).toContain(status.status);
    expect(status.timing).toEqual({ scope: 'question', seconds: 30 });
    const cancelled = await api.post<any>(`/api/multiple-choice/${session.id}/cancel`);
    expect(cancelled.status).toBe('cancelled');
    const history = await api.get<any[]>(`/api/decks/${deck.id}/multiple-choice/sessions?limit=1`);
    expect(history[0].id).toBe(session.id);
  });

  it('class schedule: create, edit, format, clear, history and restore', async () => {
    const meetings = expandRows([{ days: [0, 2], ids: {}, start: 480, end: 570, location: '' }]);
    const saved = await api.post<SavedSchedule>('/api/schedule/subjects', { name: 'Calculus', code: 'MATH1', instructor: null, location: 'R101', color: 'mint', meetings });
    expect(saved.subjects[0].meetings).toHaveLength(2);
    const overlap = await api.post<SavedSchedule>('/api/schedule/subjects', { name: 'Physics', code: null, instructor: null, location: null, color: 'rose', meetings: expandRows([{ days: [0], ids: {}, start: 540, end: 600, location: '' }]) });
    expect(overlap.warnings.length).toBe(1);
    const subject = saved.subjects[0];
    const kept = { ...meetings[0], id: subject.meetings[0].id };
    const updated = await api.put<SavedSchedule>(`/api/schedule/subjects/${subject.id}`, { name: 'Calculus I', code: 'MATH1', instructor: 'Dr. Reyes', location: 'R101', color: 'mint', meetings: [kept] });
    expect(updated.subjects.find((item) => item.id === subject.id)?.meetings).toHaveLength(1);
    await api.put('/api/schedule/preferences', { time_format: '24h' });
    expect((await api.get<ScheduleSnapshot>('/api/schedule')).time_format).toBe('24h');
    const cleared = await api.delete<ScheduleSnapshot>('/api/schedule');
    expect(cleared.subjects).toEqual([]);
    const history = await api.get<{ entries: { id: number; subject_count: number }[] }>('/api/schedule/history');
    expect(history.entries[0].subject_count).toBe(2);
    const restored = await api.post<ScheduleSnapshot>(`/api/schedule/history/${history.entries[0].id}/restore`);
    expect(restored.subjects.map((item) => item.name).sort()).toEqual(['Calculus I', 'Physics']);
    const temporary = await api.post<SavedSchedule>('/api/schedule/subjects', { name: 'Elective', code: null, instructor: null, location: null, color: 'sky', meetings: expandRows([{ days: [5], ids: {}, start: 600, end: 660, location: '' }]) });
    const afterDelete = await api.delete<ScheduleSnapshot>(`/api/schedule/subjects/${temporary.subject_id}`);
    expect(afterDelete.subjects.map((item) => item.name).sort()).toEqual(['Calculus I', 'Physics']);
  });

  it('deadlines: create, list, calendar, complete, preferences and reminders', async () => {
    const schedule = await api.get<ScheduleSnapshot>('/api/schedule');
    const pastDue = new Date(Date.now() - 2 * 3600_000);
    const overdue = await api.post<Deadline>('/api/deadlines', {
      title: 'Quiz review', type: 'quiz', subject_id: null, description: 'Chapter 3', due_date: pastDue.toISOString().slice(0, 10),
      due_time: pastDue.toISOString().slice(11, 16), timezone: 'UTC', priority: 'low', status: 'pending', reminder_mode: 'custom', reminder_offsets: [0],
    });
    const delivered = await api.post<{ notifications: { id: number; deadline_id: number }[]; unread_count: number }>('/api/deadlines/reminders/check');
    const reminder = delivered.notifications.find((item) => item.deadline_id === overdue.id);
    expect(reminder).toBeTruthy();
    await api.delete(`/api/deadlines/reminders/${reminder!.id}`);
    expect((await api.post<{ notifications: { deadline_id: number }[] }>('/api/deadlines/reminders/check')).notifications.some((item) => item.deadline_id === overdue.id)).toBe(false);
    const due = new Date(Date.now() + 2 * 86400_000);
    const created = await api.post<Deadline>('/api/deadlines', {
      title: 'Lab report', type: 'assignment', subject_id: schedule.subjects[0].id, description: null,
      due_date: localDateKey(due), due_time: '17:00', timezone: 'Asia/Manila', priority: 'high', status: 'pending',
      reminder_mode: 'custom', reminder_offsets: [1440, 60],
    });
    expect(created.reminder_offsets).toEqual([1440, 60]);
    const page = await api.get<DeadlinePage>(deadlineQuery({ status: 'active', limit: 25, offset: 0, sort: 'due' }));
    expect(page.items.map((item) => item.id)).toContain(created.id);
    const month = localDateKey(due).slice(0, 7);
    const calendar = await api.get<{ days: { date: string; count: number }[] }>(deadlineQuery({ status: 'active', calendar: true, due_from: `${month}-01`, due_to: `${month}-28` }));
    expect(Array.isArray(calendar.days)).toBe(true);
    const bySubject = await api.get<DeadlinePage>(deadlineQuery({ status: 'active', subject_id: schedule.subjects[0].id, type: 'assignment', priority: 'high' }));
    expect(bySubject.items.map((item) => item.id)).toEqual([created.id]);
    const quizzes = await api.get<DeadlinePage>(deadlineQuery({ status: 'active', type: 'quiz', priority: 'low' }));
    expect(quizzes.items.map((item) => item.id)).toEqual([overdue.id]);
    const done = await api.patch<Deadline>(`/api/deadlines/${created.id}`, { status: 'completed' });
    expect(done.completed_at).toBeTruthy();
    await expect(api.patch(`/api/deadlines/${created.id}`, { due_date: localDateKey(new Date(Date.now() + 5 * 86400_000)) })).rejects.toMatchObject({ status: 422 });
    const history = await api.get<DeadlinePage>(deadlineQuery({ status: 'completed', sort: 'completed_desc', limit: 25 }));
    expect(history.items[0].id).toBe(created.id);
    const reopened = await api.patch<Deadline>(`/api/deadlines/${created.id}`, { status: 'pending' });
    expect([reopened.status, reopened.completed_at]).toEqual(['pending', null]);
    await api.delete(`/api/deadlines/${overdue.id}`);
    const prefs = await api.put<any>('/api/deadlines/preferences', { enabled: true, offsets: [180, 1440], timezone: 'Asia/Manila' });
    expect(prefs.offsets).toEqual([1440, 180]);
    const reminders = await api.post<{ notifications: unknown[]; unread_count: number }>('/api/deadlines/reminders/check');
    expect(typeof reminders.unread_count).toBe('number');
    expect(await api.get<any>('/api/deadlines/summary')).toEqual(expect.objectContaining({ overdue: expect.any(Number) }));
    await api.delete(`/api/deadlines/${created.id}`);
  });

  it('pomodoro activity, profile, export and GWA', async () => {
    const activity = await api.post<{ study_streak: number }>('/api/activity/pomodoro');
    expect(activity.study_streak).toBeGreaterThanOrEqual(1);
    expect((await api.get<any>('/api/profiles/me')).is_owner).toBe(true);
    const summary = await api.get<{ tables: { key: string }[] }>('/api/export/summary');
    expect(summary.tables.map((table) => table.key)).toContain('cards');
    const response = await nodeFetch(`${BASE}/api/export/data.json`, { headers: { Authorization: `Bearer ${token}` } });
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toMatch(/queezo-export-\d{8}\.json/);
    const result = await gwa.post<GwaSummary>('/api/gwa/calculate', requestBody([
      { id: 1, subject: 'Math', units: '3', grade: '1.25' }, { id: 2, subject: '', units: '3', grade: '1.50' },
    ]));
    expect(result.gwa_display).toBe('1.38');
    expect(result.classification).toBe('Second Honor');
  });

  afterAll(async () => {
    if (token) await api.post('/api/auth/logout').catch(() => {});
  });
});
