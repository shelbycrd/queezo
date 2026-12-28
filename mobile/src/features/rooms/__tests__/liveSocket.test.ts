import { BASE_DELAY, MAX_DELAY, backoffDelay, createLiveSocket, socketUrl, type SocketLike } from '../liveSocket';

class FakeSocket implements SocketLike {
  onopen: SocketLike['onopen'] = null;
  onmessage: SocketLike['onmessage'] = null;
  onclose: SocketLike['onclose'] = null;
  onerror: SocketLike['onerror'] = null;
  closed = false;
  constructor(public url: string, public origin: string) {}
  close() { this.closed = true; }
  open() { this.onopen?.({}); }
  send(snapshot: unknown) { this.onmessage?.({ data: JSON.stringify(snapshot) }); }
  drop(code = 1006) { this.onclose?.({ code }); }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function harness({ ticket = async () => 'tkt', onClosed }: { ticket?: () => Promise<string>; onClosed?: () => 'retry' | 'stop' | Promise<'retry' | 'stop'> } = {}) {
  const sockets: FakeSocket[] = [];
  const timers: { fn: () => void; ms: number }[] = [];
  const snapshots: unknown[] = [];
  const statuses: string[] = [];
  let clock = 0;
  const live = createLiveSocket<{ n: number }>({
    baseUrl: 'https://queezo.example', path: '/api/rooms/r1/live', ticket,
    onSnapshot: (snapshot) => snapshots.push(snapshot), onStatus: (status) => statuses.push(status), onClosed,
    createSocket: (url, origin) => { const socket = new FakeSocket(url, origin); sockets.push(socket); return socket; },
    setTimer: (fn, ms) => { const timer = { fn, ms }; timers.push(timer); return timer; },
    clearTimer: (timer) => { const index = timers.indexOf(timer as never); if (index >= 0) timers.splice(index, 1); },
    random: () => 0.5, now: () => clock,
  });
  return {
    live, sockets, timers, snapshots, statuses,
    advance(ms: number) { clock += ms; },
    async fire() { const timer = timers.shift(); timer?.fn(); await flush(); },
  };
}

test('backoff doubles from 1 s to a 30 s cap with ±20% jitter', () => {
  expect([0, 1, 2, 3, 4].map((attempt) => backoffDelay(attempt, () => 0.5))).toEqual([1000, 2000, 4000, 8000, 16000]);
  expect(backoffDelay(10, () => 0.5)).toBe(MAX_DELAY);
  expect(backoffDelay(0, () => 0)).toBe(BASE_DELAY * 0.8);
  expect(backoffDelay(20, () => 1)).toBe(MAX_DELAY);
});

test('socket URLs use wss for https and carry only the ticket', () => {
  expect(socketUrl('https://queezo.example', '/api/rooms/r1/live', 'a+b')).toBe('wss://queezo.example/api/rooms/r1/live?ticket=a%2Bb');
  expect(socketUrl('http://localhost:8080', '/api/rooms/notifications/live', 't')).toBe('ws://localhost:8080/api/rooms/notifications/live?ticket=t');
});

test('connects with a fresh ticket per attempt and reconnects with growing delays', async () => {
  let issued = 0;
  const h = harness({ ticket: async () => `t${++issued}` });
  h.live.resume();
  await flush();
  expect(h.sockets[0].url).toContain('ticket=t1');
  expect(h.sockets[0].origin).toBe('https://queezo.example');
  h.sockets[0].open();
  h.sockets[0].send({ n: 1 });
  expect(h.snapshots).toEqual([{ n: 1 }]);
  expect(h.live.status).toBe('live');
  h.sockets[0].drop();
  await flush();
  expect(h.live.status).toBe('waiting');
  expect(h.timers.map((timer) => timer.ms)).toEqual([1000]);
  await h.fire();
  expect(h.sockets[1].url).toContain('ticket=t2'); // Tickets are single use: never reused.
  h.sockets[1].drop();
  await flush();
  expect(h.timers.map((timer) => timer.ms)).toEqual([2000]);
});

test('a stable connection resets the backoff', async () => {
  const h = harness();
  h.live.resume();
  await flush();
  h.sockets[0].drop();
  await flush();
  await h.fire();
  h.sockets[1].open();
  h.advance(25_000);
  h.sockets[1].drop();
  await flush();
  expect(h.timers.map((timer) => timer.ms)).toEqual([1000]);
});

test('background pauses without retrying; foreground reconnects at once; stale sockets are ignored', async () => {
  const h = harness();
  h.live.resume();
  await flush();
  const first = h.sockets[0];
  h.live.pause();
  expect(first.closed).toBe(true);
  expect(h.live.status).toBe('paused');
  first.send({ n: 9 }); // Handlers were detached.
  first.drop();
  await flush();
  expect(h.snapshots).toEqual([]);
  expect(h.timers).toHaveLength(0);
  h.live.resume();
  await flush();
  expect(h.sockets).toHaveLength(2);
});

test('network return skips the remaining backoff', async () => {
  const h = harness();
  h.live.resume();
  await flush();
  h.sockets[0].drop();
  await flush();
  expect(h.timers).toHaveLength(1);
  h.live.kick();
  await flush();
  expect(h.timers).toHaveLength(0);
  expect(h.sockets).toHaveLength(2);
});

test('refused tickets and owner decisions stop the socket for good', async () => {
  const refused = harness({ ticket: async () => { throw Object.assign(new Error('Study room not found.'), { status: 404 }); } });
  refused.live.resume();
  await flush();
  expect(refused.live.status).toBe('stopped');
  refused.live.resume();
  await flush();
  expect(refused.sockets).toHaveLength(0);

  const offline = harness({ ticket: async () => { throw Object.assign(new Error('Network request failed.'), { status: 0 }); } });
  offline.live.resume();
  await flush();
  expect(offline.live.status).toBe('waiting'); // Transient: retried with backoff.

  const closedRoom = harness({ onClosed: () => 'stop' });
  closedRoom.live.resume();
  await flush();
  closedRoom.sockets[0].drop(1008);
  await flush();
  expect(closedRoom.live.status).toBe('stopped');
  expect(closedRoom.timers).toHaveLength(0);
});

test('stop closes the socket and ignores late tickets', async () => {
  let release: (value: string) => void = () => {};
  const h = harness({ ticket: () => new Promise((resolve) => { release = resolve; }) });
  h.live.resume();
  h.live.stop();
  release('late');
  await flush();
  expect(h.sockets).toHaveLength(0);
  expect(h.live.status).toBe('stopped');
});

test('duplicate foreground events share a ticket and malformed frames do not mark a room live', async () => {
  let issued = 0;
  const h = harness({ ticket: async () => String(++issued) });
  h.live.resume();
  h.live.resume();
  await flush();
  expect(issued).toBe(1);
  h.sockets[0].onmessage?.({ data: '{' });
  expect(h.live.status).toBe('connecting');
  h.sockets[0].send({ n: 1 });
  expect(h.live.status).toBe('live');
});

test('a failed close refresh retries and a late decision cannot stop a resumed session', async () => {
  let finish!: (decision: 'stop') => void;
  const delayed = new Promise<'stop'>((resolve) => { finish = resolve; });
  let calls = 0;
  const h = harness({ onClosed: () => ++calls === 1 ? Promise.reject(new Error('offline')) : delayed });
  h.live.resume();
  await flush();
  h.sockets[0].drop();
  await flush();
  expect(h.live.status).toBe('waiting');
  await h.fire();
  h.sockets[1].drop();
  await flush();
  h.live.pause();
  h.live.resume();
  finish('stop');
  await flush();
  h.sockets[2].send({ n: 2 });
  expect(h.live.status).toBe('live');
  expect(h.timers).toHaveLength(0);
});
