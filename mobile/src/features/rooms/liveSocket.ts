/**
 * Reconnecting, ticket-authenticated WebSocket for Study Rooms and room notifications.
 *
 * Every (re)connection first asks the API for a fresh single-use ticket (POST /api/rooms/live-ticket,
 * Bearer-authenticated), then opens `wss://…/live?ticket=…`. The long-lived session token never appears in
 * a URL. The server stays authoritative: each message is a full snapshot, so recovery after any gap is
 * simply "reconnect and take the next snapshot"; callers also refetch over HTTP while disconnected.
 *
 * Lifecycle rules:
 * - Retries back off exponentially (1 s doubling to a 30 s cap, with jitter) and reset after a stable link.
 * - `pause()` (app backgrounded) closes the socket and stops retrying; `resume()` reconnects at once.
 *   Mobile operating systems suspend background sockets, so the app never relies on one staying open.
 * - `kick()` (network came back) retries immediately instead of waiting out the backoff.
 * - A refused ticket (401/403/404) or `onClosed` returning 'stop' ends the socket for good; the owner
 *   decides from an HTTP refetch whether access was lost (revoked session, room closed, removed member).
 */

export interface SocketLike {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code?: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  close: (code?: number) => void;
}

export type SocketFactory = (url: string, origin: string) => SocketLike;
export type LiveStatus = 'connecting' | 'live' | 'waiting' | 'paused' | 'stopped';

export interface LiveSocketOptions<T> {
  baseUrl: string;
  /** Path of the socket, e.g. `/api/rooms/<id>/live`. */
  path: string;
  /** Fetch a fresh ticket. Throw an error with `status` to report refusals. */
  ticket: () => Promise<string>;
  onSnapshot: (snapshot: T) => void;
  onStatus?: (status: LiveStatus) => void;
  /** Called after an unexpected close. Return 'stop' when the owner learned access is gone. */
  onClosed?: (code: number | undefined) => Promise<'retry' | 'stop'> | 'retry' | 'stop';
  createSocket?: SocketFactory;
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (timer: unknown) => void;
  random?: () => number;
  now?: () => number;
}

export const BASE_DELAY = 1000;
export const MAX_DELAY = 30_000;
const STABLE_MS = 20_000;
const TERMINAL_STATUS = new Set([401, 403, 404]);

/** Capped exponential backoff with ±20% jitter. `attempt` 0 is the first retry. */
export function backoffDelay(attempt: number, random = Math.random) {
  const base = Math.min(MAX_DELAY, BASE_DELAY * 2 ** Math.max(0, attempt));
  return Math.round(Math.min(MAX_DELAY, base * (0.8 + random() * 0.4)));
}

export function socketUrl(baseUrl: string, path: string, ticket: string) {
  const url = new URL(path, baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = `ticket=${encodeURIComponent(ticket)}`;
  return url.toString();
}

/** React Native's WebSocket accepts a non-standard third argument with headers on Android and iOS. */
const nativeSocket: SocketFactory = (url, origin) => {
  const Native = WebSocket as unknown as new (url: string, protocols?: string[] | null, options?: { headers: Record<string, string> }) => SocketLike;
  return new Native(url, null, { headers: { Origin: origin } });
};

export function createLiveSocket<T>(options: LiveSocketOptions<T>) {
  const {
    baseUrl, path, ticket, onSnapshot, onStatus = () => {}, onClosed = () => 'retry',
    createSocket = nativeSocket, setTimer = setTimeout, clearTimer = (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
    random = Math.random, now = Date.now,
  } = options;
  const origin = new URL(baseUrl).origin;
  let socket: SocketLike | null = null;
  let timer: unknown = null;
  let attempt = 0;
  let generation = 0;
  let openedAt: number | null = null;
  let state: LiveStatus = 'paused';
  let stopped = false;

  const setStatus = (next: LiveStatus) => { state = next; onStatus(next); };
  const clearRetry = () => { if (timer !== null) { clearTimer(timer); timer = null; } };
  function drop() {
    openedAt = null;
    const current = socket;
    socket = null;
    if (current) {
      current.onopen = current.onmessage = current.onclose = current.onerror = null;
      try { current.close(1000); } catch { /* Already closed. */ }
    }
  }
  function schedule() {
    clearRetry();
    if (stopped || state === 'paused') return;
    setStatus('waiting');
    timer = setTimer(() => { timer = null; void connect(); }, backoffDelay(attempt++, random));
  }
  async function connect() {
    if (stopped || state === 'paused' || socket) return;
    const mine = ++generation;
    setStatus('connecting');
    let raw: string;
    try {
      raw = await ticket();
    } catch (error) {
      if (mine !== generation) return;
      const status = (error as { status?: number }).status ?? 0;
      if (TERMINAL_STATUS.has(status)) { stop(); return; }
      schedule();
      return;
    }
    if (mine !== generation || stopped || (state as LiveStatus) === 'paused') return; // May change while awaiting.
    let live: SocketLike;
    try {
      live = createSocket(socketUrl(baseUrl, path, raw), origin);
    } catch {
      schedule();
      return;
    }
    socket = live;
    live.onopen = () => { openedAt = now(); };
    live.onmessage = (event) => {
      if (socket !== live) return;
      let snapshot: T;
      try { snapshot = JSON.parse(String(event.data)) as T; } catch { return; }
      onSnapshot(snapshot);
      if (socket === live && state !== 'live') setStatus('live');
    };
    live.onerror = () => { /* onclose follows and decides. */ };
    live.onclose = (event) => {
      if (socket !== live) return;
      socket = null;
      if (openedAt !== null && now() - openedAt >= STABLE_MS) attempt = 0; // A stable link resets the backoff.
      openedAt = null;
      setStatus('connecting');
      void Promise.resolve().then(() => onClosed(event?.code)).catch(() => 'retry').then((decision) => {
        if (mine !== generation) return;
        if (decision === 'stop') stop();
        else schedule();
      });
    };
  }
  function stop() {
    stopped = true;
    generation++;
    clearRetry();
    drop();
    setStatus('stopped');
  }
  return {
    /** Start or resume (foreground). Reconnects at once with a fresh ticket. */
    resume() {
      if (stopped || (state !== 'paused' && state !== 'waiting')) return;
      clearRetry();
      attempt = 0;
      setStatus('connecting');
      void connect();
    },
    /** App went to the background: close and stop retrying until `resume`. */
    pause() {
      if (stopped) return;
      generation++;
      clearRetry();
      drop();
      setStatus('paused');
    },
    /** Network returned: skip the remaining backoff. */
    kick() {
      if (stopped || state !== 'waiting') return;
      clearRetry();
      attempt = 0;
      void connect();
    },
    stop,
    get status() { return state; },
  };
}

export type LiveSocket = ReturnType<typeof createLiveSocket>;
