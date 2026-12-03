import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Network from 'expo-network';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { keys, useApi } from '../../api/hooks';
import { useToast } from '../../components';
import { createLiveSocket, type LiveStatus } from '../rooms/liveSocket';
import { arrivedInvites, type RoomInvite, type RoomOverview } from '../rooms/logic';
import type { FriendsList } from './api';

const PRESENCE_MS = 45_000;
const POLL_MS = 30_000;

interface SocialApi {
  overview: RoomOverview | null;
  liveStatus: LiveStatus;
  /** Invitation that arrived while the app was open; shown as a prompt until handled or dismissed. */
  popup: RoomInvite | null;
  dismissPopup: () => void;
  refreshRooms: () => Promise<void>;
  incomingRequests: number;
}

const SocialContext = createContext<SocialApi | null>(null);

/**
 * Signed-in social plumbing, mirroring the website's FriendsDrawer heartbeat and RoomInvitations socket:
 * - presence: POST /api/friends/presence now, every 45 s in the foreground, on return to the foreground and
 *   when the network comes back (the server treats a session as online for 2 minutes after a pulse);
 * - room invitations: the ticket-authenticated notifications socket, paused in the background, with a
 *   30-second HTTP poll whenever the socket is not live.
 */
export function SocialProvider({ children }: { children: ReactNode }) {
  const { api, userId } = useApi();
  const toast = useToast();
  const client = useQueryClient();
  const [overview, setOverview] = useState<RoomOverview | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveStatus>('connecting');
  const [popup, setPopup] = useState<RoomInvite | null>(null);
  const seen = useRef<Set<string> | null>(null);
  const presencePending = useRef(false);

  const friends = useQuery({
    queryKey: [...keys.profile(userId), 'friends'],
    queryFn: ({ signal }) => api.get<FriendsList>('/api/friends', { signal }),
    refetchInterval: () => (AppState.currentState === 'active' ? 60_000 : false),
  });

  const apply = useCallback((snapshot: RoomOverview) => {
    setOverview(snapshot);
    // The first snapshot is history; only invitations that arrive afterwards pop up.
    const arrived = seen.current ? arrivedInvites(seen.current, snapshot.invites) : [];
    seen.current = new Set(snapshot.invites.map((invite) => invite.room_id));
    if (arrived.length) {
      setPopup(arrived[0]);
      toast.show(`${arrived[0].sender.display_name} invited you to a study room.`, 'info');
    } else {
      setPopup((current) => (current && !snapshot.invites.some((invite) => invite.room_id === current.room_id) ? null : current));
    }
  }, [toast]);

  const refreshRooms = useCallback(async () => {
    try { apply(await api.get<RoomOverview>('/api/rooms')); } catch { /* Retried by the poll or the socket. */ }
  }, [api, apply]);

  const pulse = useCallback(async () => {
    if (presencePending.current || AppState.currentState !== 'active') return;
    presencePending.current = true;
    try { await api.post('/api/friends/presence'); } catch { /* Presence never interrupts study. */ }
    finally { presencePending.current = false; }
  }, [api]);

  useEffect(() => {
    const socket = createLiveSocket<RoomOverview>({
      baseUrl: api.baseUrl,
      path: '/api/rooms/notifications/live',
      ticket: () => api.post<{ ticket: string }>('/api/rooms/live-ticket', {}).then((result) => result.ticket),
      onSnapshot: apply,
      onStatus: setLiveStatus,
    });
    void refreshRooms();
    void pulse();
    if (AppState.currentState !== 'background') socket.resume();
    const presence = setInterval(() => void pulse(), PRESENCE_MS);
    const poll = setInterval(() => {
      if (socket.status !== 'live' && AppState.currentState === 'active') void refreshRooms();
    }, POLL_MS);
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') { socket.resume(); void pulse(); void refreshRooms(); void client.invalidateQueries({ queryKey: [...keys.profile(userId), 'friends'] }); }
      else if (state === 'background') socket.pause();
    });
    const netSub = Network.addNetworkStateListener((network) => {
      if (network.isConnected) { socket.kick(); void pulse(); void refreshRooms(); }
    });
    return () => {
      socket.stop();
      clearInterval(presence);
      clearInterval(poll);
      appSub.remove();
      netSub.remove();
    };
  }, [api, apply, client, pulse, refreshRooms, userId]);

  const value = useMemo<SocialApi>(() => ({
    overview, liveStatus, popup, dismissPopup: () => setPopup(null), refreshRooms,
    incomingRequests: friends.data?.incoming.length ?? 0,
  }), [overview, liveStatus, popup, refreshRooms, friends.data]);

  return <SocialContext.Provider value={value}>{children}</SocialContext.Provider>;
}

export function useSocial(): SocialApi {
  const value = useContext(SocialContext);
  if (!value) throw new Error('useSocial must be used inside <SocialProvider>.');
  return value;
}
