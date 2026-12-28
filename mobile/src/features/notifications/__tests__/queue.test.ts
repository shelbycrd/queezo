import { notificationQueue } from '../queue';

test('sign-out waits for pending reminder writes before the next account schedules', async () => {
  const enqueue = notificationQueue();
  const events: string[] = [];
  let release!: () => void;
  const pending = new Promise<void>((resolve) => { release = resolve; });
  const first = enqueue(async () => { await pending; events.push('old'); });
  const cleanup = enqueue(async () => { events.push('clear'); });
  const next = enqueue(async () => { events.push('new'); });
  await Promise.resolve();
  expect(events).toEqual([]);
  release();
  await Promise.all([first, cleanup, next]);
  expect(events).toEqual(['old', 'clear', 'new']);
});

test('a rejected schedule cannot prevent cleanup', async () => {
  const enqueue = notificationQueue();
  const failed = enqueue(async () => { throw new Error('permission denied'); });
  const cleanup = enqueue(async () => {});
  await expect(failed).rejects.toThrow('permission denied');
  await expect(cleanup).resolves.toBeUndefined();
});
