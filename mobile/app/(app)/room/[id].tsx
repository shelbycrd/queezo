import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, Share, StyleSheet, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { useApi } from '../../../src/api/hooks';
import {
  Avatar, Badge, BottomSheet, Button, Card, CardContent, ConfirmDialog, EmptyState, ErrorState, Icon, LoadingIndicator, Notice,
  ScreenContainer, SectionTitle, SegmentedControl, SelectField, SkeletonList, Stat, StatGrid, Text, TextInput, ToggleRow, useToast,
} from '../../../src/components';
import {
  CHAT_LIMIT, FRIEND_LABELS, MAX_SECONDS, MIN_SECONDS, ROOM_MODES, accuracy, orderedParticipants, participantStatus,
  remainingSeconds, startReason, validSeconds, type RoomDeck, type RoomFriend, type RoomMode, type RoomView,
} from '../../../src/features/rooms/logic';
import { useRoom } from '../../../src/features/rooms/useRoom';
import { useSocial } from '../../../src/features/social/SocialProvider';
import { answerFeedback, haptic, playSound } from '../../../src/features/settings/feedback';
import { colors, radius, spacing } from '../../../src/theme';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/**
 * A Study Room, shared with web, Android and iOS players. The server owns phases, timers, grading and
 * scores; this screen renders its snapshots and sends actions over HTTP, as the website's RoomView does.
 */
export default function RoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { refreshRooms } = useSocial();
  const { room, live, status, error, terminal, pending, act, serverNow, path, api } = useRoom(id);
  const [clock, setClock] = useState(Date.now());
  const [panel, setPanel] = useState<'people' | 'chat' | 'invite' | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [submitted, setSubmitted] = useState<{ key: string; option: string } | null>(null);
  const [decks, setDecks] = useState<RoomDeck[] | null>(null);
  const [seconds, setSeconds] = useState('30');
  const [savingSettings, setSavingSettings] = useState(false);
  const draftRevision = useRef<string | undefined>(undefined);

  useEffect(() => { const timer = setInterval(() => setClock(Date.now()), 250); return () => clearInterval(timer); }, []);
  useEffect(() => { if (room) setSeconds(String(room.seconds)); }, [room?.seconds]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hosts load the decks they can pick (their own plus public decks).
  const isHost = room?.is_host ?? false;
  useEffect(() => {
    if (!isHost) return;
    api.get<RoomDeck[]>(`${path}/decks`).then(setDecks).catch(() => setDecks([]));
  }, [isHost, api, path]);

  const questionKey = room?.session ? `${room.session.id}:${room.session.position}` : '';
  useEffect(() => { setSubmitted(null); }, [questionKey]);
  const me = room?.participants.find((member) => member.you);
  const locked = room?.question?.selected_id || (submitted?.key === questionKey ? submitted.option : null);
  const remaining = remainingSeconds(room?.session?.deadline, serverNow());
  void clock; // Re-render each tick so `remaining` stays current.

  // Settings notice for guests, as on the website.
  const optionsKey = room ? JSON.stringify([room.deck?.id, room.mode, room.seconds]) : '';
  const previousOptions = useRef('');
  useEffect(() => {
    if (previousOptions.current && optionsKey && optionsKey !== previousOptions.current && room?.phase === 'lobby' && !room.is_host) {
      toast.show('The host updated the room settings. Readiness was reset.', 'info');
    }
    previousOptions.current = optionsKey;
  }, [optionsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chat pop for messages from others that arrive while the room is open (website RoomChat).
  const lastMessage = useRef<number | null>(null);
  const newest = room?.chat?.length ? room.chat[room.chat.length - 1] : null;
  useEffect(() => {
    if (!room?.chat) return;
    const previous = lastMessage.current;
    lastMessage.current = Math.max(previous ?? 0, newest?.id ?? 0);
    if (previous !== null && room.chat.some((message) => message.id > previous && message.author.username !== me?.username)) playSound('chatPop');
  }, [newest?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Answer tone and haptic once the correct answer is revealed for this player.
  const revealKey = room?.phase === 'reveal' ? questionKey : '';
  useEffect(() => {
    if (revealKey && locked && room?.question?.correct_id) answerFeedback(locked === room.question.correct_id);
  }, [revealKey]); // eslint-disable-line react-hooks/exhaustive-deps

  if (terminal) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        <ErrorState title="Room unavailable" message={terminal} />
        <Button label="Back" onPress={() => { void refreshRooms(); router.back(); }} />
      </ScreenContainer>
    );
  }
  if (!room) {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        {error ? <ErrorState message={error} /> : <SkeletonList rows={3} label="Joining the room" />}
      </ScreenContainer>
    );
  }

  const run = async (action: string, body?: unknown, method: 'POST' | 'PATCH' = 'POST') => {
    const result = await act(action, body, method);
    if (result !== true) toast.show(result, 'error');
    return result === true;
  };

  async function saveSettings(change: { deck_id?: number | null; mode?: RoomMode; seconds?: number }) {
    if (!room || !room.is_host || room.phase !== 'lobby' || savingSettings) return;
    const next = { deck_id: room.deck?.id ?? null, mode: room.mode, seconds: room.seconds, ...change };
    if (!validSeconds(next.seconds)) { toast.show(`Enter ${MIN_SECONDS}–${MAX_SECONDS} seconds per question.`, 'error'); setSeconds(String(room.seconds)); return; }
    setSavingSettings(true);
    draftRevision.current = room.settings_revision;
    await run('settings', { ...next, expected_revision: draftRevision.current }, 'PATCH');
    setSavingSettings(false);
  }

  async function answer(optionId: string) {
    if (!room || room.phase !== 'question' || me?.spectator || locked || pending || remaining === 0 || !room.session) return;
    const key = questionKey;
    if (await run('answer', { session_id: room.session.id, position: room.session.position, option_id: optionId }) && key === questionKey) {
      setSubmitted({ key, option: optionId });
      playSound('lock');
      haptic('selection');
    }
  }

  async function leave() {
    if (await run('leave', { action: 'leave' })) {
      setLeaving(false);
      void refreshRooms();
      router.back();
    }
  }

  const people = orderedParticipants(room);
  const scores = Object.fromEntries((room.leaderboard ?? []).map((row) => [row.username, row.score]));
  const blocker = startReason(room, { saving: savingSettings });
  const deckOptions = (decks ?? []).map((deck) => ({ value: String(deck.id), label: `${deck.title} · ${deck.card_count} cards${deck.visibility === 'public' ? '' : ' · yours'}` }));
  const selectedDeck = decks?.find((deck) => deck.id === room.deck?.id);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <Stack.Screen options={{ title: `Room ${room.code}`, headerRight: () => <Button label="Leave" variant="outline" fullWidth={false} onPress={() => setLeaving(true)} /> }} />
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        {!live ? <Notice tone="info" message={status === 'paused' ? 'Paused while Queezo is in the background.' : 'Reconnecting… the room keeps going on the server.'} /> : null}
        {error ? <Notice message={error} /> : null}

        <View style={styles.row}>
          <Badge label={ROOM_MODES[room.mode]} />
          <Text tone="muted" style={{ flex: 1 }}>{room.participants.length} / {room.capacity} people</Text>
          <Button label="People" icon="people-outline" variant="secondary" fullWidth={false} onPress={() => setPanel('people')} />
          <Button label={`Chat${room.chat?.length ? ` (${room.chat.length})` : ''}`} icon="chatbubbles-outline" variant="secondary" fullWidth={false} onPress={() => setPanel('chat')} />
        </View>
        {me?.spectator ? <Notice tone="info" message="Spectating until the next session." /> : null}

        {room.phase === 'lobby' ? (
          <Card>
            <SectionTitle title="Lobby" action={<Button label="Share code" icon="share-outline" variant="outline" fullWidth={false} onPress={() => void Share.share({ message: `Join my Queezo study room: ${room.code}` })} />} />
            {room.is_host ? (
              <>
                {decks === null ? <LoadingIndicator size="small" label="Loading decks…" /> : decks.length ? (
                  <SelectField label="Study deck" value={room.deck ? String(room.deck.id) : ''} options={deckOptions} disabled={savingSettings} placeholder="Choose a deck…"
                    onChange={(value) => void saveSettings({ deck_id: Number(value) })} />
                ) : <Notice tone="info" message="No decks available to select." />}
                {selectedDeck && selectedDeck.visibility !== 'public' ? <Text variant="caption" tone="muted">Invited members can study this deck in this room.</Text> : null}
                <SegmentedControl label="Study mode" value={room.mode} disabled={savingSettings} onChange={(mode) => void saveSettings({ mode })}
                  options={[{ value: 'collaborative', label: 'Collaborative' }, { value: 'challenge', label: 'Challenge' }]} />
                <TextInput label={`Seconds per question (${MIN_SECONDS}–${MAX_SECONDS})`} value={seconds} keyboardType="number-pad" maxLength={3}
                  onChangeText={setSeconds} onBlur={() => { const value = Number(seconds); if (value !== room.seconds) void saveSettings({ seconds: value }); }}
                  onSubmitEditing={() => { const value = Number(seconds); if (value !== room.seconds) void saveSettings({ seconds: value }); }} />
                <Button label="Invite friends" icon="person-add-outline" variant="secondary" disabled={room.participants.length >= room.capacity} onPress={() => setPanel('invite')} />
                {blocker ? <Text variant="caption" tone="muted">{blocker}</Text> : null}
                <Button label="Start study" icon="play" disabled={!!blocker || !!pending} loading={pending === 'start'} onPress={() => void run('start')} />
              </>
            ) : (
              <>
                <Text>{room.deck ? `Deck: ${room.deck.title} (${room.deck.card_count} cards)` : 'The host is choosing a deck.'}</Text>
                <Text tone="muted">{ROOM_MODES[room.mode]} · {room.seconds} seconds per question</Text>
                {me?.connected && !me.spectator ? (
                  <ToggleRow label="I'm ready" hint="The host starts when everyone connected is ready." value={me.ready} disabled={!!pending}
                    onChange={(ready) => void run('ready', { ready })} />
                ) : <Text variant="caption" tone="muted">Connect to the room to mark yourself ready.</Text>}
              </>
            )}
            <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">{room.readiness.ready} of {room.readiness.total} guests ready</Text>
          </Card>
        ) : null}

        {room.phase === 'preparing' || room.phase === 'waiting' ? (
          <Card><LoadingIndicator label={room.phase === 'waiting' ? 'Loading the next question…' : 'Getting the session ready…'} /></Card>
        ) : null}
        {room.phase === 'countdown' ? (
          <Card><Text style={styles.countdown} accessibilityRole="timer" accessibilityLabel="Study starts in">{Math.min(5, Math.max(1, remaining ?? 5))}</Text></Card>
        ) : null}

        {(room.phase === 'question' || room.phase === 'reveal') && room.question && room.session ? (
          <>
            <View style={styles.row}>
              <Text variant="label" tone="muted" style={{ flex: 1 }}>Question {room.session.position + 1} of {room.session.total}</Text>
              <Text variant="bodyStrong" accessibilityRole="timer" accessibilityLabel={room.session.paused ? 'Timer paused' : `${remaining ?? 0} seconds left`}>
                {room.session.paused ? 'Ⅱ Paused' : `⏱ ${remaining ?? '–'}`}
              </Text>
              {room.phase === 'reveal' && room.mode === 'collaborative' && room.is_host ? (
                <Button label={room.session.paused ? 'Resume' : 'Pause'} variant="outline" fullWidth={false} disabled={!!pending}
                  onPress={() => void run('pause', { session_id: room.session!.id, position: room.session!.position, paused: !room.session!.paused })} />
              ) : null}
            </View>
            <Card><CardContent text={room.question.front} image={room.question.front_image} variant="heading" imageLabel="Question photo" /></Card>
            <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup" accessibilityLabel="Answer choices">
              {room.question.options.map((option, index) => {
                const revealing = room.phase === 'reveal';
                const correct = revealing && option.id === room.question!.correct_id;
                const mine = option.id === locked;
                const wrong = revealing && mine && !correct;
                const pickers = revealing ? (room.question!.responses ?? []).filter((response) => response.option_id === option.id) : [];
                const disabled = revealing || !!locked || !!me?.spectator || remaining === 0 || !!pending;
                return (
                  <Pressable key={option.id} accessibilityRole="radio" accessibilityState={{ selected: mine, disabled }}
                    accessibilityLabel={`${LETTERS[index]}: ${option.text}${correct ? ', correct answer' : ''}${mine ? ', your answer' : ''}`}
                    disabled={disabled} onPress={() => void answer(option.id)}
                    style={[styles.option, mine && !revealing && styles.locked, correct && styles.correct, wrong && styles.wrong]}>
                    <View style={styles.letter}><Text variant="label" tone="primary">{LETTERS[index]}</Text></View>
                    <Text style={{ flex: 1 }}>{option.text}</Text>
                    {pickers.length ? <Text variant="caption" tone="muted">{pickers.map((person) => person.display_name.split(' ')[0]).join(', ')}</Text> : null}
                    {correct ? <Icon name="checkmark-circle" color={colors.successText} /> : wrong ? <Icon name="close-circle" color={colors.errorText} /> : mine ? <Icon name="lock-closed" color={colors.primary} /> : null}
                  </Pressable>
                );
              })}
            </View>
            {room.phase === 'question' && locked ? <Text tone="muted">Answer locked. Waiting for the others…</Text> : null}
            {room.phase === 'reveal' && room.question.back_image ? <CardContent text="" image={room.question.back_image} imageLabel="Answer photo" /> : null}
            <Text variant="caption" tone="muted">{people.filter((person) => person.answered).length} of {people.filter((person) => !person.spectator).length} answered</Text>
          </>
        ) : null}

        {room.phase === 'results' ? (
          <Card>
            <SectionTitle title="Session results" />
            {room.results?.length ? room.results.map((row, index) => (
              <View key={row.username} style={styles.row}>
                <Text variant="bodyStrong" style={{ width: 28 }}>{room.mode === 'challenge' ? `${index + 1}.` : '•'}</Text>
                <Avatar baseUrl={api.baseUrl} avatar={row.avatar} size={36} />
                <Text style={{ flex: 1 }}>{row.display_name}</Text>
                <Text variant="caption" tone="muted">{row.correct}/{row.questions} · {accuracy(row)}%{room.mode === 'challenge' ? ` · ${row.score} pts` : ''}</Text>
              </View>
            )) : <Text tone="muted">No answers were recorded.</Text>}
            {room.session?.failed ? <Notice tone="info" message={`${room.session.failed} question(s) could not be prepared and were skipped.`} /> : null}
            {room.is_host ? <Button label="Return to lobby" disabled={!!pending} onPress={() => void run('lobby')} /> : <Text tone="muted">Waiting for the host to return to the lobby.</Text>}
          </Card>
        ) : null}

        {room.leaderboard && room.phase !== 'results' ? (
          <Card>
            <SectionTitle title="Leaderboard" />
            <StatGrid>{room.leaderboard.slice(0, 6).map((row) => <Stat key={row.username} label={row.display_name} value={`${row.score} pts`} />)}</StatGrid>
          </Card>
        ) : null}
      </ScreenContainer>

      <BottomSheet visible={panel === 'people'} onClose={() => setPanel(null)} title="Participants">
        {people.map((member) => {
          const state = participantStatus(room, member);
          return (
            <View key={member.username} style={styles.row}>
              <Avatar baseUrl={api.baseUrl} avatar={member.avatar} size={36} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{member.display_name}{member.you ? ' (you)' : ''}</Text>
                <Text variant="caption" tone="muted">{[member.host ? 'Host' : '', state.label, room.mode === 'challenge' && room.session && !member.spectator ? `${scores[member.username] ?? 0} pts` : ''].filter(Boolean).join(' · ')}</Text>
              </View>
              {!member.connected ? <Icon name="cloud-offline-outline" color={colors.muted} /> : null}
            </View>
          );
        })}
        {room.is_host && room.phase === 'lobby' ? <Button label="Invite friends" variant="secondary" onPress={() => setPanel('invite')} /> : null}
      </BottomSheet>
      <ChatSheet visible={panel === 'chat'} onClose={() => setPanel(null)} room={room} send={(text) => run('chat', { text })} sending={pending === 'chat'} />
      <InviteSheet visible={panel === 'invite'} onClose={() => setPanel(null)} path={path} full={room.participants.length >= room.capacity} revision={JSON.stringify([room.invite_revision, room.participants.map((member) => member.username)])} />
      <ConfirmDialog visible={leaving} destructive loading={pending === 'leave'} title="Leave study room?"
        message={room.is_host ? (room.participants.length > 1 ? 'The participant who joined first will become the host.' : 'The room will close when you leave.') : 'You’ll need a new invitation to rejoin after leaving.'}
        confirmLabel="Leave Room" onConfirm={() => void leave()} onCancel={() => setLeaving(false)} />
    </View>
  );
}

function ChatSheet({ visible, onClose, room, send, sending }: { visible: boolean; onClose: () => void; room: RoomView; send: (text: string) => Promise<boolean>; sending: boolean }) {
  const [draft, setDraft] = useState('');
  const list = useRef<FlatList>(null);
  const messages = room.chat ?? [];
  useEffect(() => { if (visible) setTimeout(() => list.current?.scrollToEnd({ animated: false }), 50); }, [visible, messages.length]);
  async function submit() {
    const text = draft.trim();
    if (!text || sending) return;
    if (await send(text)) setDraft((current) => (current.trim() === text ? '' : current));
  }
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Room chat">
      {messages.length ? messages.map((message, index) => {
        const grouped = index > 0 && messages[index - 1].author.username === message.author.username;
        return (
          <View key={message.id} style={{ gap: spacing.xxs }}>
            {!grouped ? <Text variant="caption" tone="muted">{message.author.display_name} · {new Date(message.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text> : null}
            <Text>{message.text}</Text>
          </View>
        );
      }) : <EmptyState icon="chatbubbles-outline" title="No messages yet" message="Say hello to the room." />}
      <TextInput label="Message" value={draft} onChangeText={setDraft} maxLength={CHAT_LIMIT} multiline hint={`${draft.length} / ${CHAT_LIMIT}`} />
      <Button label="Send" icon="send" loading={sending} disabled={!draft.trim()} onPress={() => void submit()} />
    </BottomSheet>
  );
}

function InviteSheet({ visible, onClose, path, full, revision }: { visible: boolean; onClose: () => void; path: string; full: boolean; revision: string }) {
  const toast = useToast();
  const { api } = useApi();
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ page: number; has_next: boolean; items: RoomFriend[] } | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    setFailure(null);
    api.get<{ page: number; has_next: boolean; items: RoomFriend[] }>(`${path}/friends?page=${page}`)
      .then((result) => { if (!cancelled) setData(result); })
      .catch((error) => { if (!cancelled) setFailure(describeError(error)); });
    return () => { cancelled = true; };
  }, [visible, page, revision, api, path, sending]);
  async function invite(friend: RoomFriend) {
    if (sending || full || friend.status !== 'available') return;
    setSending(friend.username);
    try {
      await api.post(`${path}/invite`, { username: friend.username });
      toast.show('Study invitation sent.', 'success');
    } catch (error) { toast.show(describeError(error), 'error'); }
    finally { setSending(null); }
  }
  return (
    <BottomSheet visible={visible} onClose={onClose} title="Invite friends">
      {failure ? <Notice message={failure} /> : !data ? <SkeletonList rows={2} label="Loading friends" /> : data.items.length ? data.items.map((friend) => (
        <View key={friend.username} style={styles.row}>
          <Text style={{ flex: 1 }}>{friend.display_name} <Text variant="caption" tone="muted">@{friend.username}</Text></Text>
          <Button label={FRIEND_LABELS[friend.status]} fullWidth={false} variant={friend.status === 'available' ? 'primary' : 'outline'}
            disabled={friend.status !== 'available' || full || !!sending} loading={sending === friend.username} onPress={() => void invite(friend)} />
        </View>
      )) : <Text tone="muted">Add friends first to invite them.</Text>}
      {data && (page > 1 || data.has_next) ? (
        <View style={styles.row}>
          <Button label="Previous" variant="outline" fullWidth={false} disabled={page === 1} onPress={() => setPage(page - 1)} />
          <Button label="Next" variant="outline" fullWidth={false} disabled={!data.has_next} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}
    </BottomSheet>
  );
}


const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexWrap: 'wrap' },
  countdown: { fontSize: 72, lineHeight: 84, textAlign: 'center' },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface },
  locked: { borderColor: colors.primary, borderWidth: 2, backgroundColor: colors.lavender },
  correct: { borderColor: colors.successLine, backgroundColor: colors.successBg, borderWidth: 2 },
  wrong: { borderColor: colors.errorLine, backgroundColor: colors.errorBg, borderWidth: 2 },
  letter: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' },
});

