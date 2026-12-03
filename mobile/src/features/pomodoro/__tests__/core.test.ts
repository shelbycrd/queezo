// Mirrors frontend/tests/pomodoro.test.mjs: the same rules decide when a pomodoro counts.
import {
  addTask, advanceTimer, clockText, createState, durationMs, pauseTimer, remainingMs, removeTask, resetTimer, restoreState,
  setSettings, skipPhase, startTimer, type TimerState,
} from '../core';

function finishPhase(state: TimerState) {
  startTimer(state, 0);
  return advanceTimer(state, state.deadline!);
}

test('default cycle follows 25/5/25/5/25/5/25/15 and repeats', () => {
  const state = createState();
  const seen: [string, number][] = [];
  for (let i = 0; i < 16; i++) {
    seen.push([state.phase, state.intervalMs / 60000]);
    expect(finishPhase(state)).toBeTruthy();
    expect([state.running, state.awaitingStart]).toEqual([false, true]);
  }
  const cycle = [['study', 25], ['short', 5], ['study', 25], ['short', 5], ['study', 25], ['short', 5], ['study', 25], ['long', 15]];
  expect(seen).toEqual([...cycle, ...cycle]);
  expect([state.totalPomodoros, state.completedInCycle, state.phase]).toEqual([8, 0, 'study']);
});

test('only completed study intervals count toward tasks', () => {
  const state = createState();
  addTask(state, { id: 'assignment', title: 'Do assignment', target: 2 });
  addTask(state, { id: 'reading', title: 'Read a chapter', target: 1 });
  finishPhase(state);
  expect(state.tasks.map((task) => task.completed)).toEqual([1, 0]);
  finishPhase(state); // short break
  expect(state.tasks.map((task) => task.completed)).toEqual([1, 0]);
  const notice = finishPhase(state);
  expect(notice?.title).toBe('Task complete');
  expect(notice?.message).toContain('Moving on to “Read a chapter”.');
});

test('wall-clock deadlines, pause, and resume retain exact remaining time', () => {
  const state = createState();
  startTimer(state, 1000);
  expect(remainingMs(state, 61_000)).toBe(1_440_000);
  pauseTimer(state, 61_000);
  expect([state.running, state.remainingMs]).toEqual([false, 1_440_000]);
  startTimer(state, 500_000);
  expect(state.deadline).toBe(1_940_000);
  expect(clockText(remainingMs(state, 500_000))).toBe('24:00');
});

test('duplicate completion checks and a late wake-up credit one interval only', () => {
  const state = createState();
  startTimer(state, 0);
  expect(advanceTimer(state, 10 * 60 * 60 * 1000)).toBeTruthy(); // backgrounded overnight
  expect(advanceTimer(state, 10 * 60 * 60 * 1000)).toBeNull();
  expect([state.totalPomodoros, state.phase, state.running]).toEqual([1, 'short', false]);
});

test('a restored state keeps an active task, deadline, settings, and progress', () => {
  const state = createState();
  addTask(state, { id: 't', title: 'Essay', target: 3 });
  setSettings(state, { study: 50, short: 10, long: 30 });
  startTimer(state, 0);
  const restored = restoreState(JSON.parse(JSON.stringify(state)));
  expect([restored.running, restored.deadline, restored.assignedTaskId, restored.settings.study]).toEqual([true, 3_000_000, 't', 50]);
});

test('skip moves on without crediting skipped study or binding the next task early', () => {
  const state = createState();
  addTask(state, { id: 't', title: 'Essay', target: 1 });
  startTimer(state, 0);
  skipPhase(state);
  expect([state.phase, state.totalPomodoros, state.tasks[0].completed, state.assignedTaskId, state.awaitingStart]).toEqual(['short', 0, 0, null, true]);
});

test('settings changes apply immediately when idle and decimals round to exact milliseconds', () => {
  const state = createState();
  setSettings(state, { study: 0.01, short: 5, long: 15 });
  expect(state.intervalMs).toBe(600);
  expect(durationMs(state.settings, 'study')).toBe(600);
  expect(() => setSettings(state, { study: 0, short: 5, long: 15 })).toThrow(/0.01–180/);
  expect(() => setSettings(state, { study: 1.234, short: 5, long: 15 })).toThrow(/two decimal places/);
});

test('reset and removal never fabricate credit; the active task cannot be removed', () => {
  const state = createState();
  addTask(state, { id: 't', title: 'Essay', target: 2 });
  startTimer(state, 0);
  expect(() => removeTask(state, 't')).toThrow(/Reset the current study timer/);
  resetTimer(state);
  removeTask(state, 't');
  expect([state.tasks, state.totalPomodoros]).toEqual([[], 0]);
  expect(() => addTask(state, { id: 'x', title: ' ', target: 1 })).toThrow(/1–160/);
  expect(() => addTask(state, { id: 'y', title: 'Ok', target: 100 })).toThrow(/1–99/);
});

test('corrupt saved state is rejected without crashing the timer', () => {
  for (const saved of [null, { version: 2 }, { ...createState(), phase: 'nap' }, { ...createState(), tasks: [{ id: '', title: 'x', target: 1, completed: 0 }] },
    { ...createState(), remainingMs: -1 }, { ...createState(), running: true, deadline: null }]) {
    expect(restoreState(saved)).toEqual(createState());
  }
});
