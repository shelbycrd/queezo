import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { describeError } from '../../../src/api/errors';
import { useApi, useInvalidate } from '../../../src/api/hooks';
import { Button, Card, CardContent, ConfirmDialog, ErrorState, Notice, ProgressBar, ScreenContainer, SkeletonList, Text, useToast } from '../../../src/components';
import { loadTiming, saveTiming, type ClassicTiming } from '../../../src/features/study/timing';
import { colors, radius, spacing } from '../../../src/theme';

interface StudyState {
  id: string; deck_id: number; deck_title: string; status: 'active' | 'completed' | 'exited'; started_at: string;
  total_cards: number; completed_cards: number; total_reviews: number; presentation_number: number | null;
  presentation_token: string | null; revealed: boolean;
  current_card: { id: number; card_type: string; front: string; front_image?: string; back?: string; back_image?: string; review_count: number; target_reviews: number } | null;
}
type Difficulty = 'hard' | 'normal' | 'easy';
const RATINGS: [Difficulty, string, string][] = [['hard', 'Hard', 'More practice'], ['normal', 'Normal', 'Getting there'], ['easy', 'Easy', 'Feeling confident']];

/** Classic mode. The server schedules cards, keeps the answer until reveal, and records every rating. */
export default function ClassicStudy() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const { api, userId } = useApi();
  const invalidate = useInvalidate();
  const path = `/api/study/${encodeURIComponent(id)}`;
  const [state, setState] = useState<StudyState | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [pending, setPending] = useState(false);
  const [ending, setEnding] = useState(false);
  const [confirmExit, setConfirmExit] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [now, setNow] = useState(Date.now());
  const timing = useRef<ClassicTiming | null>(null);
  const mounted = useRef(true);
  const busy = useRef(false);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const [session, saved] = await Promise.all([api.get<StudyState>(path), timing.current ? Promise.resolve(timing.current) : loadTiming(userId, id)]);
      timing.current = saved;
      if (mounted.current) setState(session);
    } catch (error) { if (mounted.current) setLoadError(error); }
  }, [api, id, path, userId]);

  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, [load]);

  // A finished or exited session shows its summary.
  useEffect(() => {
    if (state && state.status !== 'active') {
      invalidate('decks', 'dashboard');
      router.replace({ pathname: '/summary/[id]', params: { id } });
    }
  }, [state, id, router, invalidate]);

  // Start or continue the countdown for this presentation (per question) or the whole deck.
  useEffect(() => {
    const value = timing.current;
    if (!state || state.status !== 'active' || value?.mode !== 'timed') return;
    if (!value.deadline || (value.scope === 'question' && value.presentation !== state.presentation_number)) {
      const next: ClassicTiming = { ...value, deadline: Date.now() + value.seconds * 1000, presentation: state.presentation_number ?? undefined, expiredPresentation: undefined };
      timing.current = next;
      void saveTiming(userId, id, next);
      setTimedOut(false);
    }
  }, [state, id, userId]);

  const body = () => ({ presentation_number: state!.presentation_number, presentation_token: state!.presentation_token });

  const recover = useCallback(async (failure: unknown) => {
    if (!mounted.current) return;
    toast.show(describeError(failure), 'error');
    try { setState(await api.get<StudyState>(path)); } catch { /* Keep the original actionable error. */ }
  }, [api, path, toast]);

  const action = useCallback(async (difficulty?: Difficulty) => {
    if (!state || busy.current || ending || (!difficulty && state.revealed)) return;
    busy.current = true;
    setPending(true);
    try {
      let current = state;
      if (!current.revealed) {
        current = await api.post<StudyState>(`${path}/reveal`, body());
        if (!mounted.current) return;
        setState(current);
      }
      if (difficulty) {
        const rated = await api.post<StudyState>(`${path}/rate`, { presentation_number: current.presentation_number, presentation_token: current.presentation_token, difficulty });
        if (mounted.current) setState(rated);
      }
    } catch (failure) {
      await recover(failure);
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state, ending, api, path, recover]);

  const leave = useCallback(async (timeout = false) => {
    if (!state || busy.current) return;
    busy.current = true;
    setPending(true);
    if (timeout) setEnding(true);
    try {
      await api.post(`${path}/exit`);
      invalidate('decks', 'dashboard');
      if (!mounted.current) return;
      if (timeout) router.replace({ pathname: '/summary/[id]', params: { id } });
      else router.back();
    } catch (failure) {
      if (mounted.current) toast.show(describeError(failure) + (timeout ? ' Use Exit to end the session.' : ''), 'error');
    } finally {
      busy.current = false;
      if (mounted.current) setPending(false);
    }
  }, [state, api, path, invalidate, router, id, toast]);

  // Tick the clock; on expiry reveal the answer (per question) or end the session (whole deck).
  useEffect(() => {
    if (timing.current?.mode !== 'timed' || state?.status !== 'active') return undefined;
    const tick = () => {
      const value = timing.current;
      if (value?.mode !== 'timed' || AppState.currentState !== 'active') return;
      setNow(Date.now());
      if ((value.deadline ?? 0) > Date.now() || busy.current || ending) return;
      if (value.scope === 'deck') { void leave(true); return; }
      setTimedOut(true);
      if (value.expiredPresentation !== state.presentation_number) {
        const next = { ...value, expiredPresentation: state.presentation_number ?? undefined };
        timing.current = next;
        void saveTiming(userId, id, next);
        void action();
      }
    };
    const timer = setInterval(tick, 250);
    tick();
    return () => clearInterval(timer);
  }, [state, ending, action, leave, id, userId]);

  if (loadError && !state) {
    return <ScreenContainer edges={['bottom', 'left', 'right']} centered><ErrorState message={describeError(loadError)} onRetry={() => void load()} /></ScreenContainer>;
  }
  if (!state || state.status !== 'active' || !state.current_card) {
    return <ScreenContainer edges={['bottom', 'left', 'right']}><SkeletonList rows={2} label="Loading study session" /></ScreenContainer>;
  }

  const card = state.current_card;
  const value = timing.current;
  const remaining = value?.mode === 'timed' ? Math.max(0, Math.ceil(((value.deadline ?? 0) - now) / 1000)) : null;
  const clock = remaining === null ? null : `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`;

  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      <Stack.Screen options={{ title: state.deck_title, headerRight: () => <Button label="Exit" variant="outline" fullWidth={false} disabled={pending} onPress={() => setConfirmExit(true)} /> }} />
      <View style={{ gap: spacing.xs }}>
        <View style={styles.row}>
          <Text variant="label" tone="muted" style={{ flex: 1 }}>{state.completed_cards} of {state.total_cards} cards complete</Text>
          {clock ? (
            <Text variant="bodyStrong" accessibilityLabel={`${value?.mode === 'timed' && value.scope === 'deck' ? 'Deck' : 'Question'} time remaining ${clock}`} style={remaining !== null && remaining <= 5 ? { color: colors.errorText } : null}>⏱ {clock}</Text>
          ) : null}
        </View>
        <ProgressBar label="Session progress" value={state.completed_cards} max={state.total_cards} />
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={state.revealed ? 'Card answer shown' : 'Reveal the answer'}
        accessibilityState={{ disabled: state.revealed || pending }}
        disabled={state.revealed || pending}
        onPress={() => void action()}
        style={styles.flash}
      >
        <Text variant="caption" tone="muted">Question · review {card.review_count + (state.revealed ? 0 : 1)} of {card.target_reviews}</Text>
        <CardContent text={card.front} image={card.front_image} variant="heading" imageLabel="Question photo" />
        {state.revealed ? (
          <>
            <View style={styles.divider} />
            <Text variant="caption" tone="muted">Answer</Text>
            <CardContent text={card.back ?? ''} image={card.back_image} variant="bodyStrong" imageLabel="Answer photo" />
          </>
        ) : (
          <Text tone="primary" variant="label" style={{ textAlign: 'center', marginTop: spacing.md }}>Tap to reveal the answer</Text>
        )}
      </Pressable>

      {timedOut && state.revealed ? <Notice tone="info" message="Time ran out, so the answer was revealed. Rate how well you knew it." /> : null}

      {state.revealed ? (
        <Card>
          <Text variant="bodyStrong">How well did you know it?</Text>
          <View style={styles.ratings}>
            {RATINGS.map(([difficulty, label, hint]) => (
              <Pressable
                key={difficulty}
                accessibilityRole="button"
                accessibilityLabel={`${label}: ${hint}`}
                accessibilityState={{ disabled: pending }}
                disabled={pending}
                onPress={() => void action(difficulty)}
                style={({ pressed }) => [styles.rating, pressed && { backgroundColor: colors.lavender }, pending && { opacity: 0.5 }]}
              >
                <Text variant="bodyStrong" tone="primary">{label}</Text>
                <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>{hint}</Text>
              </Pressable>
            ))}
          </View>
        </Card>
      ) : (
        <Button label="Reveal answer" icon="eye-outline" loading={pending} onPress={() => void action()} />
      )}

      <ConfirmDialog
        visible={confirmExit}
        title="End this session?"
        message="Your progress so far is saved in the deck's session history."
        confirmLabel="End session"
        loading={pending}
        onConfirm={() => { setConfirmExit(false); void leave(); }}
        onCancel={() => setConfirmExit(false)}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flash: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: spacing.lg, gap: spacing.sm, minHeight: 240 },
  divider: { height: 1, backgroundColor: colors.line, marginVertical: spacing.sm },
  ratings: { flexDirection: 'row', gap: spacing.sm },
  rating: { flex: 1, minHeight: 72, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, padding: spacing.sm, gap: spacing.xxs },
});
