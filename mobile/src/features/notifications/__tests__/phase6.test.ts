import type { Deadline } from '../../deadlines/logic';
import { mimeFromBytes, photoPlan, toBase64 } from '../../flashcards/photoPlan';
import { linkRoute } from '../../links/deepLinks';
import { addTask, createState, startTimer, pauseTimer } from '../../pomodoro/core';
import { appPath, nextRecents, normalizeQuery, parseRecents, searchRequestPath } from '../../search/logic';
import { DEFAULT_PREFERENCES, parsePreferences } from '../../settings/preferences';
import { MAX_DEADLINE_NOTIFICATIONS, deadlineId, notificationPath, planDeadlines, planPomodoro, pomodoroId, reconcile } from '../plan';

const NOW = Date.parse('2026-12-03T00:00:00Z');
const deadline = (overrides: Partial<Deadline>): Deadline => ({
  id: 1, subject_id: null, subject: null, title: 'Lab report', type: 'assignment', description: null, due_date: '2026-12-05',
  due_time: '17:00', due_at: '2026-12-05T09:00:00Z', timezone: 'Asia/Manila', priority: 'medium', status: 'pending',
  completed_at: null, completed_late: false, created_at: '', updated_at: '', reminder_mode: 'default', reminder_offsets: [], ...overrides,
});

describe('Pomodoro notification', () => {
  test('one notification at the running deadline, with the in-app alert text; none when paused', () => {
    const state = createState();
    addTask(state, { id: 't', title: 'Essay', target: 1 });
    expect(planPomodoro(state, 7, NOW)).toBeNull();
    startTimer(state, NOW);
    const planned = planPomodoro(state, 7, NOW)!;
    expect(planned.identifier).toBe(pomodoroId(7));
    expect(planned.date).toBe(NOW + 25 * 60_000);
    expect(planned.title).toBe('Task complete');
    expect(planned.body).toContain('Short break is ready');
    expect(state.running).toBe(true); // Planning never advances the real timer (no double credit).
    expect(state.totalPomodoros).toBe(0);
    pauseTimer(state, NOW + 1000);
    expect(planPomodoro(state, 7, NOW + 1000)).toBeNull();
  });
});

describe('Deadline notifications', () => {
  const defaults = { enabled: true, offsets: [1440, 180], timezone: null };
  test('use custom offsets, account defaults, or nothing, and skip past and completed items', () => {
    const planned = planDeadlines([
      deadline({ id: 1, reminder_mode: 'default' }),
      deadline({ id: 2, reminder_mode: 'custom', reminder_offsets: [0, 60] }),
      deadline({ id: 3, reminder_mode: 'disabled' }),
      deadline({ id: 4, status: 'completed' }),
      deadline({ id: 5, due_at: '2026-12-03T01:00:00Z' }), // 1 day and 3 h before are already past
    ], defaults, 9, NOW);
    expect(new Set(planned.map((item) => item.identifier))).toEqual(new Set([deadlineId(9, 1, 1440), deadlineId(9, 1, 180), deadlineId(9, 2, 60), deadlineId(9, 2, 0)]));
    expect(planned.map((item) => item.identifier)).toEqual([deadlineId(9, 1, 1440), deadlineId(9, 1, 180), deadlineId(9, 2, 60), deadlineId(9, 2, 0)]); // soonest first
    expect(planDeadlines([deadline({})], { ...defaults, enabled: false }, 9, NOW)).toEqual([]);
    const many = Array.from({ length: 80 }, (_, index) => deadline({ id: index + 1, reminder_mode: 'custom', reminder_offsets: [0] }));
    expect(planDeadlines(many, defaults, 9, NOW)).toHaveLength(MAX_DEADLINE_NOTIFICATIONS);
  });

  test('reconciling keeps unchanged reminders, replaces moved ones and clears other accounts', () => {
    const wanted = planDeadlines([deadline({ reminder_mode: 'custom', reminder_offsets: [60, 0] })], null, 9, NOW);
    const [first, second] = wanted;
    const result = reconcile([
      { identifier: first.identifier, date: first.date },
      { identifier: second.identifier, date: second.date - 5000 }, // due time moved
      { identifier: deadlineId(9, 77, 0), date: NOW + 1 }, // deleted or completed deadline
      { identifier: deadlineId(3, 1, 0), date: NOW + 1 }, // previous account on this device
      { identifier: pomodoroId(3), date: NOW + 1 },
      { identifier: pomodoroId(9), date: NOW + 1 }, // this account's timer is managed elsewhere
    ], wanted, 9);
    expect(result.cancel.sort()).toEqual([second.identifier, deadlineId(9, 77, 0), deadlineId(3, 1, 0), pomodoroId(3)].sort());
    expect(result.schedule.map((item) => item.identifier)).toEqual([second.identifier]);
  });

  test('legacy and generic invitations only open the current inbox', () => {
    expect(notificationPath({ type: 'room_invite', room_id: 'old', url: 'queezo://room/old' }, 'remote', 3)).toBe('/study-rooms');
    expect(notificationPath({ type: 'room_invite' }, 'remote', 9)).toBe('/study-rooms');
    expect(notificationPath({ url: 'https://evil.example/x' }, 'remote', 9)).toBeNull();
  });

  test('local taps must match both the signed-in user and the scheduled item', () => {
    const data = { url: 'queezo://deadline-editor?id=12' };
    expect(notificationPath(data, deadlineId(9, 12, 0), 9)).toBe('/deadline-editor?id=12');
    expect(notificationPath(data, deadlineId(90, 12, 0), 9)).toBeNull();
    expect(notificationPath(data, deadlineId(9, 123, 0), 9)).toBeNull();
    expect(notificationPath({ url: 'queezo://pomodoro' }, pomodoroId(9), 9)).toBe('/pomodoro');
    expect(notificationPath({ url: 'queezo://pomodoro' }, pomodoroId(3), 9)).toBeNull();
  });
});

describe('Deep links', () => {
  const token = 'A'.repeat(43);
  test('website paths, the queezo scheme and https links map to app routes', () => {
    expect(linkRoute(`queezo://shared/${token}`)).toBe(`/shared/${token}`);
    expect(linkRoute(`https://queezo.example.edu/shared/${token}?utm=1`)).toBe(`/shared/${token}`);
    expect(linkRoute('https://queezo.example.edu/u/Study_Buddy')).toBe('/user/study_buddy');
    expect(linkRoute('queezo://rooms/0D4D8446-EFC3-4FC3-9F58-1AD751B77FEB')).toBe('/room/0d4d8446-efc3-4fc3-9f58-1ad751b77feb');
    expect(linkRoute('/deck/42')).toBe('/deck/42');
    expect(linkRoute('queezo://pomodoro/')).toBe('/pomodoro');
  });
  test('unknown, malformed and traversal links are rejected', () => {
    for (const url of ['queezo://admin', 'https://x.example/shared/short', 'queezo://user/a', 'queezo://room/not-a-uuid', '/deck/1/../2', '', null, 'javascript:alert(1)']) {
      expect(linkRoute(url)).toBeNull();
    }
  });
});

describe('Photos keep their format when they fit', () => {
  test('base64 encoding matches the standard alphabet and padding', () => {
    const bytes = (text: string) => new Uint8Array([...text].map((char) => char.charCodeAt(0)));
    expect(toBase64(bytes('Man'))).toBe('TWFu');
    expect(toBase64(bytes('Ma'))).toBe('TWE=');
    expect(toBase64(bytes('M'))).toBe('TQ==');
    expect(toBase64(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('iVBORw==');
  });
  test('originals within limits stay untouched; PNG/WebP try PNG before JPEG; others go straight to JPEG', () => {
    expect(photoPlan('png', 500_000, 1000, 1000)).toBe('original');
    expect(photoPlan('webp', 1_572_864, 4000, 4000)).toBe('original');
    const png = photoPlan('png', 3_000_000, 2000, 2000);
    expect(Array.isArray(png) && png.slice(0, 4).every(([, format]) => format === 'png')).toBe(true);
    expect(Array.isArray(png) && png[4][1]).toBe('jpeg'); // Fallback: transparency only goes when no PNG fits.
    expect(Array.isArray(png) && png.at(-1)).toEqual([900, 'jpeg', 0.5]);
    expect(Array.isArray(photoPlan('webp', 2_000_000, 1000, 1000))).toBe(true);
    const jpeg = photoPlan('jpeg', 3_000_000, 4000, 3000);
    expect(Array.isArray(jpeg) && jpeg.every(([, format]) => format === 'jpeg') && jpeg[0]).toEqual([2048, 'jpeg', 0.9]);
    expect(Array.isArray(photoPlan('png', 100_000, 5000, 4000))).toBe(true); // over 16 MP
    expect(Array.isArray(photoPlan(null, 100_000, 1000, 1000))).toBe(true); // e.g. HEIC from an iPhone
  });
  test('the type is read from the first bytes', () => {
    expect(mimeFromBytes(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(mimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(mimeFromBytes(new Uint8Array([0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50]))).toBe('webp');
    expect(mimeFromBytes(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63]))).toBeNull(); // HEIC
  });
});

describe('Preferences and search', () => {
  test('preferences default to on and ignore malformed values', () => {
    expect(parsePreferences(null)).toEqual(DEFAULT_PREFERENCES);
    expect(parsePreferences('{"sounds":false,"haptics":"no","extra":1}')).toEqual({ ...DEFAULT_PREFERENCES, sounds: false });
    expect(parsePreferences('not json')).toEqual(DEFAULT_PREFERENCES);
  });
  test('search mirrors the website: queries, recent visits and result paths', () => {
    expect(normalizeQuery('  cell   biology  ')).toBe('cell biology');
    expect(normalizeQuery('x'.repeat(100))).toHaveLength(80);
    expect(searchRequestPath('cell bio', 'mine', 0)).toBe('/api/search?q=cell%20bio&type=mine&page=1');
    expect(appPath('/deck/12')).toBe('/deck/12');
    expect(appPath('/u/learner')).toBe('/user/learner');
    expect(appPath('/admin')).toBeNull();
    const refs = nextRecents(['deck:1', 'user:amy'], 'user:amy');
    expect(refs).toEqual(['user:amy', 'deck:1']);
    expect(nextRecents(refs, 'bad ref')).toBe(refs);
    expect(nextRecents(Array.from({ length: 10 }, (_, index) => `deck:${index}`), 'deck:99')).toHaveLength(10);
    expect(parseRecents('["deck:1","nope",5]')).toEqual(['deck:1']);
  });
});
