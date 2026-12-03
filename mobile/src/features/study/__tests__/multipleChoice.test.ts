// Mirrors frontend/tests/multiple-choice.test.mjs for the ported session controller.
import { ApiError } from '../../../api/errors';
import { multipleChoiceSession, scoreSummary, type McSession, type McView } from '../multipleChoice';

const path = '/api/multiple-choice/test';
const question = { id: 'first', front: 'Question', front_image: null, eliminated_option_id: null, attempts_remaining: 2, options: [
  { id: 'a', text: 'A' }, { id: 'b', text: 'B' }, { id: 'c', text: 'C' }, { id: 'd', text: 'D' },
] };

function session(status: McSession['status'], { ready = 0, failed = 0, answered = 0, correct = 0 } = {}) {
  return { status, answered, correct, progress: { ready, failed, completed: ready + failed, total: 2 } } as McSession;
}

type Handler = (url: string, init?: { method?: string; body?: unknown }) => Promise<unknown>;

function fixture(handler: Handler, { expectedDelay = 1500, now = Date.now, answerFeedback }: { expectedDelay?: number; now?: () => number; answerFeedback?: (correct: boolean) => void } = {}) {
  const updates: McView[] = [];
  const calls: [string, { method?: string; body?: unknown } | undefined][] = [];
  const timers = new Map<number, () => void>();
  let id = 0;
  const controller = multipleChoiceSession('test', {
    update: (value) => updates.push(value),
    answerFeedback,
    request: ((url: string, init?: { method?: 'GET' | 'POST'; body?: unknown }) => {
      calls.push([url, init?.method === 'POST' ? { method: 'POST', ...(init.body !== undefined ? { body: init.body } : {}) } : undefined]);
      return handler(url, init);
    }) as never,
    setTimer: ((fn: () => void, delay: number) => { expect(delay).toBe(expectedDelay); timers.set(++id, fn); return id; }) as never,
    clearTimer: ((key: number) => { timers.delete(key); }) as never,
    now,
  });
  return {
    controller, calls, timers, latest: () => updates[updates.length - 1],
    async poll() {
      expect(timers.size).toBe(1);
      const [key, fn] = timers.entries().next().value as [number, () => void];
      timers.delete(key);
      fn();
      await new Promise((resolve) => setTimeout(resolve, 0));
    },
  };
}

test('preparation polls actual progress, fetches the question only once active, and stops polling', async () => {
  const states = [session('preparing'), session('preparing', { ready: 1 }), session('active', { ready: 2 })];
  const f = fixture(async (url) => (url.endsWith('/question') ? { session: session('active', { ready: 2 }), question } : states.shift()));
  await f.controller.refresh();
  expect(f.latest().session?.progress.completed).toBe(0);
  expect(f.latest().question).toBeNull();
  await f.poll();
  expect(f.latest().session?.progress.completed).toBe(1);
  await f.poll();
  expect(f.latest().question).toBe(question);
  expect(f.timers.size).toBe(0);
  expect(f.calls.map(([url]) => url)).toEqual([path, path, path, path + '/question']);
});

test('duplicate answer clicks are blocked and only the server result supplies the grade', async () => {
  let resolveGrade: (value: unknown) => void = () => {};
  const answer = new Promise((resolve) => { resolveGrade = resolve; });
  const state = session('active', { ready: 1, failed: 1 });
  const f = fixture(async (url) => (url === path ? state : url.endsWith('/question') ? { session: state, question } : answer));
  await f.controller.refresh();
  await f.controller.answer('foreign-option');
  const pending = f.controller.answer('d');
  await f.controller.answer('d');
  expect(f.latest().grade).toBeNull();
  expect(f.latest().pending).toBe('answer');
  expect(f.calls[f.calls.length - 1]).toEqual([path + '/answer', { method: 'POST', body: { question_id: 'first', option_id: 'd' } }]);
  expect(f.calls).toHaveLength(3);
  const graded = { session: session('completed', { ready: 1, failed: 1, answered: 1 }), is_correct: false, question_id: 'first', selected_option_id: 'd', correct_option: question.options[1], back_image: null };
  resolveGrade(graded);
  await pending;
  expect(f.latest().grade).toBe(graded);
  f.controller.next();
  expect(f.latest().grade).toBeNull();
  expect(f.latest().session?.status).toBe('completed');
  expect(scoreSummary(f.latest().session!)).toEqual({ correct: 0, incorrect: 1, total: 1, accuracy: 0 });
});

test('a first miss eliminates only that option and keeps the question open', async () => {
  const state = session('active', { ready: 2 });
  const feedback: boolean[] = [];
  const f = fixture(async (url) => {
    if (url.endsWith('/answer')) return { retry: true, is_correct: false, question: { ...question, eliminated_option_id: 'a', attempts_remaining: 1 }, session: state };
    return url === path ? state : { session: state, question };
  }, { answerFeedback: (correct) => feedback.push(correct) });
  await f.controller.refresh();
  await f.controller.answer('a');
  expect(f.latest().grade).toBeNull();
  expect(f.latest().question?.eliminated_option_id).toBe('a');
  expect(feedback).toEqual([false]);
  await f.controller.answer('a'); // The eliminated option is ignored locally.
  expect(f.calls.filter(([url]) => url.endsWith('/answer'))).toHaveLength(1);
});

test('a conflict reloads the latest question instead of showing a fabricated grade', async () => {
  let answered = 0;
  const f = fixture(async (url) => {
    if (url.endsWith('/answer')) { answered = 1; throw new ApiError('client', 'Already answered', 409); }
    const state = session('active', { ready: 2, answered });
    return url === path ? state : { session: state, question: answered ? { ...question, id: 'second' } : question };
  });
  await f.controller.refresh();
  await f.controller.answer('a');
  expect(f.latest().grade).toBeNull();
  expect(f.latest().question?.id).toBe('second');
  expect(f.latest().message).toMatch(/latest saved progress/);
});

test('network errors pause polling until an explicit refresh, and expiry is terminal', async () => {
  let requests = 0;
  const f = fixture(async () => {
    if (++requests === 2) throw new ApiError('network', 'Offline', 0);
    return session(requests === 1 ? 'preparing' : 'expired');
  });
  await f.controller.refresh();
  await f.poll();
  expect(f.latest().problem?.status).toBe(0);
  expect(f.timers.size).toBe(0);
  await f.controller.refresh();
  expect(f.latest().session?.status).toBe('expired');
  expect(f.timers.size).toBe(0);
});

test('failure can retry, continue with ready questions, or cancel through the existing API', async () => {
  const partial = session('failed', { ready: 1, failed: 1 });
  const f = fixture(async (url) => {
    if (url.endsWith('/retry')) return session('preparing', { ready: 1 });
    if (url.endsWith('/continue')) return session('active', { ready: 1, failed: 1 });
    if (url.endsWith('/cancel')) return session('cancelled', { ready: 1, failed: 1 });
    if (url.endsWith('/question')) return { session: session('active', { ready: 1, failed: 1 }), question };
    return partial;
  });
  await f.controller.refresh();
  await f.controller.transition('retry');
  expect(f.latest().session?.status).toBe('preparing');
  await f.poll();
  await f.controller.transition('continue');
  expect(f.latest().question).toBe(question);
  await f.controller.transition('cancel');
  expect([f.latest().session?.status, f.latest().question, f.timers.size]).toEqual(['cancelled', null, 0]);
  expect(f.calls.filter(([, init]) => init?.method === 'POST').map(([url]) => url)).toEqual([path + '/retry', path + '/continue', path + '/question', path + '/cancel']);
});

test('a per-question timeout opens the next question and reports the missed answer', async () => {
  let opened = 0;
  const f = fixture(async (url) => {
    if (!url.endsWith('/question')) return session('active', { ready: 2 });
    opened++;
    return { session: { ...session('active', { ready: 2 }), timing: { scope: 'question', seconds: 30 }, timed_out: opened - 1 }, question: { ...question, id: `q${opened}` }, remaining_ms: 30_000 };
  }, { expectedDelay: 30_000, now: () => 0 });
  await f.controller.refresh();
  expect(f.latest().clock).toBe(30_000);
  const [key, fire] = f.timers.entries().next().value as [number, () => void];
  f.timers.delete(key);
  fire();
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(f.latest().question?.id).toBe('q2');
  expect(f.latest().message).toMatch(/Time ran out/);
});

test('stopping aborts reads and discards a late response', async () => {
  let release: (value: unknown) => void = () => {};
  const f = fixture(() => new Promise((resolve) => { release = resolve; }));
  const pending = f.controller.refresh();
  f.controller.stop();
  release(session('active', { ready: 1 }));
  await pending;
  expect(f.latest().session).toBeNull();
  expect(f.timers.size).toBe(0);
});
