import * as Network from 'expo-network';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { isApiError } from '../../api/errors';
import { useApi } from '../../api/hooks';
import { createLiveSocket, type LiveStatus } from './liveSocket';
import { isNewer, type RoomView } from './logic';

const TERMINAL = new Set([403, 404]);

/**
 * One Study Room: an HTTP snapshot plus the live socket. Writes go over HTTP (as on the website); the
 * socket only delivers authoritative snapshots, and its open connection is what marks this member as
 * connected. 401 is handled globally by the API client (the session ended: back to sign-in).
 */
export function useRoom(roomId: string) {
  const { api } = useApi();
  const path = `/api/rooms/${encodeURIComponent(roomId)}`;
  const [room, setRoom] = useState<RoomView | null>(null);
  const [status, setStatus] = useState<LiveStatus>('connecting');
  const [error, setError] = useState<string | null>(null);
  const [terminal, setTerminal] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const lastServerTime = useRef(-Infinity);
  const offset = useRef(0);
  const live = useRef(false);
  const alive = useRef(true);

  const update = useCallback((state: RoomView) => {
    if (!alive.current || !isNewer(state, lastServerTime.current)) return;
    lastServerTime.current = Date.parse(state.server_time);
    offset.current = lastServerTime.current - Date.now();
    setRoom(state);
    setError(null);
  }, []);

  /** Returns false when access is gone for good (room closed, removed, or not a member). */
  const refresh = useCallback(async () => {
    try {
      const latest = await api.get<RoomView>(path);
      update(latest);
      return true;
    } catch (failure) {
      if (!alive.current) return false;
      const message = failure instanceof Error ? failure.message : 'Could not load the room.';
      if (isApiError(failure) && (TERMINAL.has(failure.status) || failure.kind === 'auth')) {
        setTerminal(message);
        setRoom(null);
        return false;
      }
      setError(message);
      return true;
    }
  }, [api, path, update]);

  useEffect(() => {
    alive.current = true;
    const socket = createLiveSocket<RoomView>({
      baseUrl: api.baseUrl,
      path: `${path}/live`,
      ticket: () => api.post<{ ticket: string }>('/api/rooms/live-ticket', { room_id: roomId }).then((result) => result.ticket),
      onSnapshot: update,
      onStatus: (next) => { live.current = next === 'live'; if (alive.current) setStatus(next); },
      onClosed: async () => ((await refresh()) ? 'retry' : 'stop'),
    });
    void refresh();
    if (AppState.currentState !== 'background') socket.resume();
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') { socket.resume(); void refresh(); }
      else if (state === 'background') socket.pause();
    });
    const netSub = Network.addNetworkStateListener((network) => {
      if (network.isConnected) { socket.kick(); void refresh(); }
    });
    return () => {
      alive.current = false;
      socket.stop();
      appSub.remove();
      netSub.remove();
    };
  }, [api, path, roomId, refresh, update]);

  useEffect(() => { if (terminal) live.current = false; }, [terminal]);

  /** POST/PATCH a room action. Returns true on success; failures surface as the returned message. */
  const act = useCallback(async (action: string, body?: unknown, method: 'POST' | 'PATCH' = 'POST'): Promise<string | true> => {
    if (pending) return 'Please wait for the previous action.';
    setPending(action);
    try {
      if (method === 'PATCH') await api.patch(`${path}/${action}`, body);
      else await api.post(`${path}/${action}`, body);
      if (!live.current && action !== 'leave') await refresh();
      return true;
    } catch (failure) {
      return failure instanceof Error ? failure.message : 'That action failed.';
    } finally {
      if (alive.current) setPending(null);
    }
  }, [api, path, pending, refresh]);

  /** Device time corrected to the server's clock, for countdowns. */
  const serverNow = useCallback(() => Date.now() + offset.current, []);

  return { room, status, live: status === 'live', error, terminal, pending, refresh, act, serverNow, path, api };
}
