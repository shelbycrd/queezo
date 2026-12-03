// Port of frontend/js/multiple-choice-session.js. The server owns grading, timing and preparation;
// this controller only sequences reads, polls preparation and publishes a view. Keep the two in step.

import { isApiError } from '../../api/errors';

export type McStatus = 'preparing' | 'failed' | 'active' | 'completed' | 'cancelled' | 'expired';
export interface McOption { id: string; text: string }
export interface McSession {
  id: string; mode: 'multiple_choice'; deck_id: number | null; shared?: boolean; deck_title: string; status: McStatus;
  preparing: boolean; study_started: boolean; can_start: boolean; question_ready: boolean;
  progress: { total: number; completed: number; ready: number; failed: number };
  opening: { ready: number; target: number };
  failures: { card_id: number; reason: string }[]; answered: number; correct: number;
  created_at: string; expires_at: string; finished_at: string | null;
  timing?: { scope: 'question' | 'deck'; seconds: number }; timed_out?: number; deck_time_over?: boolean;
}
export interface McQuestion {
  id: string; front: string; front_image: string | null; options: McOption[];
  eliminated_option_id: string | null; attempts_remaining: number;
}
export interface McGrade {
  question_id: string; selected_option_id: string; is_correct: boolean; correct_option: McOption;
  back_image: string | null; session: McSession;
}
export interface McView {
  session: McSession | null; question: McQuestion | null; grade: McGrade | null; clock: number | null;
  pending: string | null; problem: { status: number; message: string } | null; message: string;
}

export const SESSION_LABELS: Record<McStatus, string> = {
  preparing: 'Preparing', failed: 'Preparation needs attention', active: 'In progress',
  completed: 'Completed', cancelled: 'Cancelled', expired: 'Expired',
};

export const FAILURE_LABELS: Record<string, string> = {
  generation_failed: 'Could not prepare three distinct choices. Retry the failed cards.',
  insufficient_distractors: 'Too few distinct choices for this card.',
  ollama_unavailable: 'Some choices could not be prepared. Try again shortly.',
  generation_timeout: 'Preparing the choices took too long. Retry the failed cards.',
  invalid_ai_response: 'The choices could not be prepared. Retry the failed cards.',
  card_missing: 'The card was deleted or is no longer accessible.',
  card_changed: 'The card changed during preparation.',
  preparation_timeout: 'Preparation ran out of time.',
  study_timeout: 'The study timer ended before this question was prepared.',
  interrupted: 'Preparation was interrupted.',
  history_media_limit: 'The account reached its study photo storage limit.',
  preparation_failed: 'Could not prepare this card.',
};

export function scoreSummary(session: McSession) {
  const { correct, answered } = session;
  const attempted = answered + (session.timed_out ?? 0);
  return {
    correct, incorrect: answered - correct, total: session.progress.ready,
    accuracy: attempted ? Math.round((correct / attempted) * 100) : null,
  };
}

type Request = <T>(path: string, init?: { method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal }) => Promise<T>;
const statusOf = (error: unknown) => (isApiError(error) ? error.status : 0);
const messageOf = (error: unknown) => (error instanceof Error ? error.message : 'Something went wrong.');

export function multipleChoiceSession(sessionId: string, {
  update, request, active = () => true, answerFeedback = () => {},
  setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now,
}: {
  update: (view: McView) => void; request: Request; active?: () => boolean; answerFeedback?: (correct: boolean) => void;
  setTimer?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  clearTimer?: (timer: ReturnType<typeof setTimeout> | undefined) => void; now?: () => number;
}) {
  const path = `/api/multiple-choice/${encodeURIComponent(sessionId)}`;
  const reads = new AbortController();
  const view: McView = { session: null, question: null, grade: null, clock: null, pending: null, problem: null, message: '' };
  let version = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const current = (token: number) => !reads.signal.aborted && active() && token === version;
  const publish = () => update({ ...view });
  const studying = (session: McSession) => session.status === 'active' && session.study_started !== false;
  function clearPoll() { clearTimer(timer); timer = undefined; }
  function schedule(token: number) {
    if (!current(token) || view.problem) return;
    const preparing = view.session?.preparing ?? view.session?.status === 'preparing';
    const timeLeft = view.session?.status === 'active' && view.clock &&
      (!view.grade || view.session.timing?.scope === 'deck') ? Math.max(0, view.clock - now()) : null;
    if (timeLeft !== null && (!preparing || timeLeft <= 1500)) {
      timer = setTimer(() => void run('clock', readState), timeLeft);
    } else if (preparing) {
      timer = setTimer(() => void poll(), 1500);
    }
  }
  async function readState(token: number, savedSession?: McSession) {
    let session = savedSession ?? await request<McSession>(path, { signal: reads.signal });
    if (!current(token)) return;
    if (session.can_start && !session.study_started) {
      try {
        session = await request<McSession>(path + '/start', { method: 'POST' });
      } catch (error) {
        if (!current(token) || ![409, 410].includes(statusOf(error))) throw error;
        session = await request<McSession>(path, { signal: reads.signal });
        if (session.can_start && !session.study_started) throw error;
      }
      if (!current(token)) return;
    }
    let question: McQuestion | null = null;
    let clock: number | null = null;
    if (studying(session) && (session.timing || session.question_ready !== false)) {
      const opened = await request<{ session: McSession; question: McQuestion | null; remaining_ms: number | null }>(path + '/question', { method: 'POST' });
      session = opened.session;
      question = opened.question;
      if (Number.isFinite(opened.remaining_ms)) clock = now() + (opened.remaining_ms as number);
    }
    if (current(token)) {
      if (session.status === 'active' && (session.timed_out ?? 0) > (view.session?.timed_out ?? 0)) {
        view.message = 'Time ran out. The missed question was skipped.';
      }
      Object.assign(view, { session, question, clock, grade: null });
    }
  }
  function report(error: unknown) {
    view.problem = { status: statusOf(error), message: messageOf(error) };
  }
  async function poll() {
    const token = version;
    if (!current(token) || view.pending) return;
    try {
      const session = await request<McSession>(path, { signal: reads.signal });
      if (!current(token)) return;
      const previous = view.session!;
      const changed = session.progress.completed !== previous.progress.completed ||
        (['status', 'can_start', 'preparing', 'study_started', 'question_ready', 'answered', 'timed_out', 'deck_time_over'] as const)
          .some((key) => session[key] !== previous[key]);
      if (session.can_start && !session.study_started) {
        await run('start', (nextToken) => readState(nextToken, session));
      } else if (changed) {
        const sameProgress = session.answered === previous.answered && session.timed_out === previous.timed_out;
        const keepQuestion = view.question && sameProgress && !session.deck_time_over &&
          (studying(session) || (view.grade && session.status === 'completed'));
        if (keepQuestion) view.session = session;
        else await readState(token, session);
        if (current(token)) publish();
      }
    } catch (error) {
      if (current(token)) { report(error); publish(); }
    } finally {
      schedule(token);
    }
  }
  async function run(action: string, operation: (token: number) => Promise<void>) {
    if (!current(version) || view.pending) return;
    clearPoll();
    const token = ++version;
    Object.assign(view, { pending: action, problem: null, message: '' });
    publish();
    try {
      await operation(token);
    } catch (error) {
      if (!current(token)) return;
      if (action !== 'refresh' && [409, 410].includes(statusOf(error))) {
        try {
          await readState(token);
          if (current(token) && !view.message && statusOf(error) === 409 && view.session?.status === 'active') {
            view.message = 'The session changed. Showing your latest saved progress.';
          }
        } catch (refreshError) {
          if (current(token)) report(refreshError);
        }
      } else {
        report(error);
      }
    } finally {
      if (current(token)) {
        view.pending = null;
        publish();
        schedule(token);
      }
    }
  }
  return {
    refresh: () => run('refresh', readState),
    answer(optionId: string) {
      if (view.session?.status !== 'active' || view.grade || view.problem ||
          view.question?.eliminated_option_id === optionId ||
          !view.question?.options.some((option) => option.id === optionId)) return;
      const body = { question_id: view.question.id, option_id: optionId };
      return run('answer', async (token) => {
        const result = await request<McGrade & { retry?: boolean; question?: McQuestion }>(path + '/answer', { method: 'POST', body });
        if (!current(token)) return;
        view.session = result.session;
        if (result.retry) view.question = result.question ?? view.question;
        else view.grade = result;
        answerFeedback(result.is_correct);
      });
    },
    next() {
      if (!view.grade) return;
      if (view.session?.status === 'completed') {
        Object.assign(view, { grade: null, question: null, clock: null });
        publish();
        return undefined;
      }
      return run('next', readState);
    },
    transition(action: 'start' | 'retry' | 'continue' | 'cancel') {
      if (view.problem) return undefined;
      return run(action, async (token) => {
        const session = await request<McSession>(`${path}/${action}`, { method: 'POST' });
        if (current(token)) await readState(token, session);
      });
    },
    stop() {
      ++version;
      clearPoll();
      reads.abort();
    },
  };
}
