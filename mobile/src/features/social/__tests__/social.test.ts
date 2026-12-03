// Mirrors frontend/tests for achievements, password change, home friend ordering and room helpers.
import {
  accuracy, arrivedInvites, isNewer, orderedParticipants, participantStatus, remainingSeconds, roomReference, startReason, validSeconds,
  type Participant, type RoomInvite,
} from '../../rooms/logic';
import { achievementProgress, displayNameLocked, maskedEmail, passwordChangeProblem, shareTokenFrom, sortFriends, sortedAchievements, usernameFrom } from '../api';
import { shuffle } from '../practice';

const person = (overrides: Partial<Participant>): Participant => ({
  username: 'u', display_name: 'U', host: false, you: false, ready: false, spectator: false, connected: true, ...overrides,
});

test('achievement progress mirrors the website, including daily goals', () => {
  expect(achievementProgress({ key: 'k', name: 'N', description: '', unlocked: false, goal: 10, progress: 3, scope: 'lifetime' }))
    .toEqual({ value: 3, goal: 10, percent: 30, label: '3 of 10' });
  expect(achievementProgress({ key: 'k', name: 'N', description: '', unlocked: false, goal: 10, progress: 12, scope: 'daily' })?.label).toBe('10 of 10 today');
  expect(achievementProgress({ key: 'k', name: 'N', description: '', unlocked: true, goal: 10, progress: 10 })).toBeNull();
  expect(achievementProgress({ key: 'k', name: 'N', description: '', unlocked: false })).toBeNull(); // visitors get no goal
  const sorted = sortedAchievements([
    { key: 'a', name: 'A', description: '', unlocked: false }, { key: 'b', name: 'B', description: '', unlocked: true }, { key: 'c', name: 'C', description: '', unlocked: false },
  ]);
  expect(sorted.map((item) => item.key)).toEqual(['b', 'a', 'c']);
});

test('password changes are checked like the website before sending', () => {
  expect(passwordChangeProblem({ current: '', replacement: 'x', confirm: 'x' })).toMatch(/current password/);
  expect(passwordChangeProblem({ current: 'old', replacement: '', confirm: '' })).toMatch(/new password/);
  expect(passwordChangeProblem({ current: 'old', replacement: 'short', confirm: 'short' })).toMatch(/11–1024/);
  expect(passwordChangeProblem({ current: 'old', replacement: 'long enough pass', confirm: 'different pass!' })).toMatch(/do not match/);
  expect(passwordChangeProblem({ current: 'long enough pass', replacement: 'long enough pass', confirm: 'long enough pass' })).toMatch(/different/);
  expect(passwordChangeProblem({ current: 'old', replacement: 'long enough pass', confirm: 'long enough pass' })).toBe('');
});

test('friends sort online first, then by name; links and handles resolve', () => {
  expect(sortFriends([
    { username: 'zed', display_name: 'Zed', online: false }, { username: 'amy', display_name: 'Amy', online: false }, { username: 'bob', display_name: 'Bob', online: true },
  ]).map((friend) => friend.username)).toEqual(['bob', 'amy', 'zed']);
  const token = 'A'.repeat(43);
  expect(shareTokenFrom(`https://queezo.example/shared/${token}?x=1`)).toBe(token);
  expect(shareTokenFrom(token)).toBe(token);
  expect(shareTokenFrom('https://evil.example/not-a-share')).toBeNull();
  expect(usernameFrom('https://queezo.example/u/Learner_1')).toBe('learner_1');
  expect(usernameFrom('@study.buddy')).toBe('study.buddy');
  expect(usernameFrom('no spaces allowed')).toBeNull();
  expect(maskedEmail('learner@example.com')).toBe('l' + '*'.repeat(18));
  expect(displayNameLocked({ display_name_next_change_at: new Date(Date.now() + 60_000).toISOString() })).toBe(true);
  expect(displayNameLocked({ display_name_next_change_at: null })).toBe(false);
});

test('room helpers follow RoomView: timers, readiness labels, ordering and start blockers', () => {
  expect(remainingSeconds('2026-12-02T10:00:10Z', Date.parse('2026-12-02T10:00:00.500Z'))).toBe(10);
  expect(remainingSeconds('2026-12-02T10:00:00Z', Date.parse('2026-12-02T10:00:05Z'))).toBe(0);
  expect(remainingSeconds(null, 0)).toBeNull();
  expect(accuracy({ questions: 3, correct: 2 })).toBe(67);
  expect(accuracy({ questions: 0, correct: 0 })).toBe(0);
  const lobby = { phase: 'lobby' as const };
  expect(participantStatus(lobby, person({ connected: false })).label).toBe('Disconnected');
  expect(participantStatus(lobby, person({ spectator: true })).label).toBe('Spectating');
  expect(participantStatus(lobby, person({ host: true })).label).toBe('Ready not required');
  expect(participantStatus(lobby, person({ ready: true })).label).toBe('Ready');
  expect(participantStatus({ phase: 'question' }, person({})).label).toBe('');
  const people = [person({ username: 'a' }), person({ username: 'b' }), person({ username: 'c' })];
  const board = [{ username: 'c', display_name: 'C', correct: 1, answered: 1, questions: 1, score: 9 }, { username: 'a', display_name: 'A', correct: 0, answered: 1, questions: 1, score: 0 }];
  expect(orderedParticipants({ participants: people, leaderboard: board }).map((p) => p.username)).toEqual(['c', 'a', 'b']);
  expect(startReason({ deck: null, readiness_blocker: null })).toBe('Choose a deck with flashcards.');
  expect(startReason({ deck: { id: 1, title: 'T', card_count: 3 }, readiness_blocker: 'Waiting' })).toBe('Waiting');
  expect(startReason({ deck: { id: 1, title: 'T', card_count: 3 }, readiness_blocker: null }, { saving: true })).toBe('Saving room settings…');
  expect([9, 10, 120, 121, 30.5].map(validSeconds)).toEqual([false, true, true, false, false]);
});

test('older snapshots never replace newer ones; new invitations are detected', () => {
  expect(isNewer({ server_time: '2026-12-02T10:00:01Z' }, Date.parse('2026-12-02T10:00:00Z'))).toBe(true);
  expect(isNewer({ server_time: '2026-12-02T09:59:59Z' }, Date.parse('2026-12-02T10:00:00Z'))).toBe(false);
  const invite = (room_id: string) => ({ room_id, code: 'ABCD1234', sender: { username: 's', display_name: 'S' }, sent_at: '' }) as RoomInvite;
  expect(arrivedInvites(new Set(['r1']), [invite('r1'), invite('r2')]).map((item) => item.room_id)).toEqual(['r2']);
  expect(roomReference(' 3fa9c21b ')).toBe('3fa9c21b');
  expect(roomReference('https://q.example/rooms/0d4d8446-efc3-4fc3-9f58-1ad751b77feb')).toBe('0d4d8446-efc3-4fc3-9f58-1ad751b77feb');
  expect(roomReference('nope')).toBeNull();
});

test('shared practice shuffles a copy and keeps every card', () => {
  const input = [1, 2, 3, 4, 5];
  const output = shuffle(input, () => 0);
  expect(input).toEqual([1, 2, 3, 4, 5]);
  expect([...output].sort()).toEqual(input);
  expect(output).not.toEqual(input);
});
