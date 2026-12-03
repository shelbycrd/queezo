// Study Room view types and helpers, ported from frontend/src/services/rooms.js and RoomView.vue.
// The server owns room state, timers, grading and scores; these helpers only present its snapshots.

export type RoomPhase = 'lobby' | 'preparing' | 'countdown' | 'waiting' | 'question' | 'reveal' | 'results' | 'closed';
export type RoomMode = 'collaborative' | 'challenge';

export interface Person { username: string; display_name: string; avatar?: string | null }
export interface Participant extends Person {
  host: boolean; you: boolean; ready: boolean; spectator: boolean; connected: boolean; answered?: boolean;
}
export interface Standing extends Person { correct: number; answered: number; questions: number; score: number }
export interface ChatMessage { id: number; author: Person; text: string; created_at: string }
export interface RoomOption { id: string; text: string }
export interface RoomView {
  id: string; code: string; name: string; phase: RoomPhase; mode: RoomMode; seconds: number; settings_revision: string;
  readiness_blocker: string | null; readiness: { ready: number; total: number }; invite_revision: [number, string | null];
  is_host: boolean; share_private: boolean; capacity: number; server_time: string;
  deck: { id: number; title: string; card_count: number } | null;
  participants: Participant[]; chat?: ChatMessage[];
  session?: { id: string; position: number; total: number; failed: number; deadline: string | null; paused: boolean };
  leaderboard?: Standing[]; results?: Standing[];
  question?: {
    front: string; front_image: string | null; options: RoomOption[]; selected_id: string | null;
    correct_id?: string; back_image?: string | null;
    responses?: (Person & { option_id: string | null; correct: boolean })[];
  };
}
export interface RoomInvite { room_id: string; code: string; sender: Person; sent_at: string }
export interface RoomOverview { invites: RoomInvite[]; rooms: { id: string; code: string; phase: RoomPhase }[] }
export interface RoomDeck { id: number; title: string; visibility: string; card_count: number }
export interface RoomFriend extends Person { status: 'member' | 'invited' | 'full' | 'available' }

export const ROOM_MODES: Record<RoomMode, string> = { collaborative: 'Collaborative', challenge: 'Challenge' };
export const MIN_SECONDS = 10;
export const MAX_SECONDS = 120;
export const CHAT_LIMIT = 500;
export const ACTIVE_PHASES: RoomPhase[] = ['preparing', 'countdown', 'waiting', 'question', 'reveal'];
export const FRIEND_LABELS: Record<RoomFriend['status'], string> = { member: 'Already Joined', invited: 'Invited', full: 'Unavailable', available: 'Invite' };

export function remainingSeconds(deadline: string | null | undefined, serverNow: number) {
  const time = Date.parse(deadline ?? '');
  return Number.isFinite(time) ? Math.max(0, Math.ceil((time - serverNow) / 1000)) : null;
}

export const accuracy = (result: Pick<Standing, 'questions' | 'correct'>) =>
  result.questions ? Math.round((100 * result.correct) / result.questions) : 0;

/** Invitations present now that were not in the previously seen set. */
export const arrivedInvites = (seen: Set<string>, invites: RoomInvite[]) => invites.filter((invite) => !seen.has(invite.room_id));

/** Snapshots can arrive from the socket and from HTTP; never let an older one replace a newer one. */
export function isNewer(state: Pick<RoomView, 'server_time'>, lastServerTime: number) {
  const time = Date.parse(state.server_time);
  return !(time < lastServerTime);
}

export function participantStatus(room: Pick<RoomView, 'phase'>, member: Participant) {
  if (!member.connected) return { kind: 'disconnected', label: 'Disconnected' } as const;
  if (member.spectator) return { kind: 'spectator', label: 'Spectating' } as const;
  if (room.phase !== 'lobby') return { kind: 'neutral', label: '' } as const;
  return member.host ? { kind: 'neutral', label: 'Ready not required' } as const
    : member.ready ? { kind: 'ready', label: 'Ready' } as const : { kind: 'waiting', label: 'Not ready' } as const;
}

/** During a challenge the participant list follows the leaderboard order. */
export function orderedParticipants(room: Pick<RoomView, 'participants' | 'leaderboard'>) {
  const people = room.participants ?? [];
  if (!room.leaderboard) return people;
  const rank = new Map(room.leaderboard.map((entry, index) => [entry.username, index]));
  return [...people].sort((a, b) => (rank.get(a.username) ?? people.length) - (rank.get(b.username) ?? people.length));
}

/** Why the host cannot start yet, or null. Mirrors RoomView's startReason. */
export function startReason(room: Pick<RoomView, 'deck' | 'readiness_blocker'>, { saving = false, changed = false } = {}) {
  if (saving) return 'Saving room settings…';
  if (changed) return 'Wait for the room settings to sync.';
  if (!room.deck?.card_count) return 'Choose a deck with flashcards.';
  return room.readiness_blocker;
}

export const validSeconds = (value: number) => Number.isInteger(value) && value >= MIN_SECONDS && value <= MAX_SECONDS;

/** A room code (8 hex characters) or a room link/ID typed by the user. */
export function roomReference(input: string) {
  const text = input.trim();
  const match = /([0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12})/.exec(text) ?? /\b([0-9a-fA-F]{8})\b/.exec(text);
  return match ? match[1] : null;
}
