import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { useApi, useInvalidate } from '../../../src/api/hooks';
import {
  Button, Card, CardContent, ConfirmDialog, ErrorState, Icon, LoadingIndicator, Notice, ProgressBar, ScreenContainer,
  SkeletonList, Stat, StatGrid, Text,
} from '../../../src/components';
import { StudyOptionsSheet } from '../../../src/features/study/StudyOptionsSheet';
import {
  FAILURE_LABELS, SESSION_LABELS, multipleChoiceSession, scoreSummary, type McOption, type McView,
} from '../../../src/features/study/multipleChoice';
import { answerFeedback } from '../../../src/features/settings/feedback';
import { colors, radius, spacing } from '../../../src/theme';

const EMPTY: McView = { session: null, question: null, grade: null, clock: null, pending: null, problem: null, message: '' };
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export default function MultipleChoiceScreen() {
  const { id, shared } = useLocalSearchParams<{ id: string; shared?: string }>();
  const router = useRouter();
  const { api } = useApi();
  const invalidate = useInvalidate();
  const [view, setView] = useState<McView>(EMPTY);
  const [clockNow, setClockNow] = useState(Date.now());
  const [again, setAgain] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const alive = useRef(true);

  const controller = useMemo(() => multipleChoiceSession(id, {
    request: (path, init) => (init?.method === 'POST' ? api.post(path, init.body, { signal: init.signal }) : api.get(path, { signal: init?.signal })),
    update: (state) => { setClockNow(Date.now()); setView(state); },
    active: () => alive.current,
    answerFeedback,
  }), [api, id]);

  useEffect(() => {
    alive.current = true;
    void controller.refresh();
    return () => { alive.current = false; controller.stop(); };
  }, [controller]);

  // Timed sessions: the server's deadline drives the clock; re-read when the app returns.
  useEffect(() => {
    const timer = setInterval(() => setClockNow(Date.now()), 250);
    const subscription = AppState.addEventListener('change', (status) => { if (status === 'active') void controller.refresh(); });
    return () => { clearInterval(timer); subscription.remove(); };
  }, [controller]);

  const { session, question, grade, pending, problem } = view;
  useEffect(() => { if (session?.status === 'completed') invalidate('decks', 'dashboard'); }, [session?.status, invalidate]);

  const showClock = view.clock && !problem && (grade || session?.status === 'active');
  const seconds = view.clock ? Math.max(0, Math.ceil((view.clock - clockNow) / 1000)) : 0;
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
  const deckPath = session?.deck_id ? { pathname: '/deck/[id]' as const, params: { id: String(session.deck_id) } } : null;
  const back = () => (deckPath ? router.dismissTo(deckPath) : router.back());

  const header = <Stack.Screen options={{ title: session?.deck_title ?? 'Multiple-Choice' }} />;

  if (problem) {
    const unavailable = [401, 404].includes(problem.status);
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        {header}
        <ErrorState title={unavailable ? 'This session is unavailable' : 'Something went wrong'} message={problem.message}
          onRetry={unavailable ? undefined : () => void controller.refresh()} />
        <Button label="Back to deck" variant="outline" onPress={back} />
      </ScreenContainer>
    );
  }
  if (!session) {
    return <ScreenContainer edges={['bottom', 'left', 'right']}>{header}<SkeletonList rows={3} label="Loading session" /></ScreenContainer>;
  }

  const isOption = (option: McOption) => ({
    correct: option.id === grade?.correct_option?.id,
    chosen: option.id === grade?.selected_option_id,
    eliminated: option.id === question?.eliminated_option_id,
  });
  const completedCount = session.answered + (session.timed_out ?? 0);
  const ordinal = completedCount + (grade ? 0 : 1);
  const preparing = session.status === 'preparing' || (session.can_start && !session.study_started);

  // ---- Completed -------------------------------------------------------------------------------
  if (session.status === 'completed' && !grade) {
    const score = scoreSummary(session);
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        {header}
        <View style={{ alignItems: 'center', gap: spacing.sm }}>
          <Icon name="trophy-outline" size={56} color={colors.primary} />
          <Text variant="title" style={{ textAlign: 'center' }}>Multiple-Choice complete</Text>
        </View>
        <Card>
          <StatGrid>
            <Stat label="Correct" value={score.correct} />
            <Stat label="Incorrect" value={score.incorrect} />
            {session.timed_out ? <Stat label="Timed out" value={session.timed_out} /> : null}
            <Stat label="Questions" value={score.total} />
            <Stat label="Accuracy" value={score.accuracy === null ? '—' : `${score.accuracy}%`} />
          </StatGrid>
        </Card>
        {session.failures.length ? <Notice tone="info" message={`${session.failures.length} card${session.failures.length === 1 ? '' : 's'} could not be prepared and were skipped.`} /> : null}
        {session.deck_id || shared ? <Button label="Study again" icon="refresh" onPress={() => setAgain(true)} /> : null}
        <Button label={session.shared ? 'Back' : 'Return to deck'} variant="outline" onPress={back} />
        {session.deck_id || shared ? (
          <StudyOptionsSheet deckId={session.deck_id ?? undefined} sharedToken={session.deck_id ? undefined : shared} visible={again} initialMode="multiple-choice" onClose={() => setAgain(false)} />
        ) : null}
      </ScreenContainer>
    );
  }

  // ---- Cancelled or expired --------------------------------------------------------------------
  if (session.status === 'cancelled' || session.status === 'expired') {
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']} centered>
        {header}
        <ErrorState title={SESSION_LABELS[session.status]} message={session.status === 'expired' ? 'This session expired before it was finished.' : 'This session was cancelled.'} />
        <Text tone="muted" style={{ textAlign: 'center' }}>{session.answered} answered · {session.correct} correct</Text>
        <Button label="Back to deck" variant="outline" onPress={back} />
      </ScreenContainer>
    );
  }

  // ---- Preparing or failed ---------------------------------------------------------------------
  if (preparing || session.status === 'failed') {
    const percent = session.opening.target ? Math.round((session.opening.ready * 100) / session.opening.target) : 0;
    const failed = session.status === 'failed';
    return (
      <ScreenContainer edges={['bottom', 'left', 'right']}>
        {header}
        <Card>
          <Text variant="heading">{failed ? 'Preparation needs attention' : 'Preparing your questions'}</Text>
          <Text tone="muted">
            {failed ? 'Some choices could not be prepared. Retry them, continue with the ready questions, or use Classic Mode.'
              : 'Queezo is preparing distinct choices for your first questions. This can take a moment.'}
          </Text>
          {!failed ? <ProgressBar label="First questions prepared" value={session.opening.ready} max={session.opening.target} /> : null}
          <Text variant="caption" tone="muted" accessibilityLiveRegion="polite">
            {failed ? `${session.progress.ready} ready · ${session.progress.failed} failed of ${session.progress.total}` : `${percent}% of the first ${session.opening.target} questions ready · ${session.progress.ready} of ${session.progress.total} total`}
          </Text>
          {!failed ? <LoadingIndicator size="small" /> : null}
        </Card>
        {session.failures.length ? (
          <Card>
            <Text variant="bodyStrong">Cards that need attention</Text>
            {session.failures.slice(0, 8).map((item, index) => (
              <Text key={`${item.card_id}-${index}`} variant="caption" tone="muted">• {FAILURE_LABELS[item.reason] ?? FAILURE_LABELS.preparation_failed}</Text>
            ))}
          </Card>
        ) : null}
        {failed ? (
          <>
            <Button label="Retry failed cards" icon="refresh" loading={pending === 'retry'} disabled={!!pending} onPress={() => void controller.transition('retry')} />
            {session.progress.ready ? <Button label="Continue with ready questions" variant="secondary" loading={pending === 'continue'} disabled={!!pending} onPress={() => void controller.transition('continue')} /> : null}
          </>
        ) : session.can_start ? (
          <Button label="Start now" icon="play" loading={pending === 'start'} disabled={!!pending} onPress={() => void controller.transition('start')} />
        ) : null}
        <Button label="Cancel session" variant="destructive" disabled={!!pending} onPress={() => setConfirmCancel(true)} />
        <ConfirmDialog visible={confirmCancel} destructive title="Cancel this session?" message="Prepared questions are discarded. Your deck is unchanged."
          confirmLabel="Cancel session" cancelLabel="Keep preparing" loading={pending === 'cancel'}
          onConfirm={() => { setConfirmCancel(false); void controller.transition('cancel'); }} onCancel={() => setConfirmCancel(false)} />
      </ScreenContainer>
    );
  }

  // ---- Active: question, retry, feedback or waiting --------------------------------------------
  return (
    <ScreenContainer edges={['bottom', 'left', 'right']}>
      {header}
      <View style={{ gap: spacing.xs }}>
        <View style={styles.row}>
          <Text variant="label" tone="muted" style={{ flex: 1 }}>Question {Math.min(ordinal, session.progress.ready || ordinal)} of {session.preparing ? session.progress.total - session.progress.failed : session.progress.ready}</Text>
          {showClock ? (
            <Text variant="bodyStrong" accessibilityLabel={`${session.timing?.scope === 'deck' ? 'Deck' : 'Question'} time ${clock}`} style={seconds <= 5 ? { color: colors.errorText } : null}>⏱ {clock}</Text>
          ) : null}
        </View>
        <ProgressBar label="Questions completed" value={completedCount} max={Math.max(1, session.progress.total - session.progress.failed)} />
        <Text variant="caption" tone="muted">{session.correct} correct so far</Text>
      </View>
      {view.message ? <Notice tone="info" message={view.message} /> : null}

      {question ? (
        <>
          <Card>
            <Text variant="caption" tone="muted">Question</Text>
            <CardContent text={question.front} image={question.front_image} variant="heading" imageLabel="Question photo" />
          </Card>
          {question.eliminated_option_id && !grade ? (
            <Notice tone="info" message="Not quite. One option was removed. Try once more." />
          ) : null}
          <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup" accessibilityLabel="Answer choices">
            {question.options.map((option, index) => {
              const state = isOption(option);
              const disabled = !!grade || state.eliminated || !!pending;
              const tone = grade ? (state.correct ? 'correct' : state.chosen ? 'wrong' : 'plain') : state.eliminated ? 'eliminated' : 'plain';
              return (
                <Pressable
                  key={option.id}
                  accessibilityRole="radio"
                  accessibilityLabel={`${LETTERS[index]}: ${option.text}${tone === 'correct' ? ', correct answer' : tone === 'wrong' ? ', your answer, incorrect' : tone === 'eliminated' ? ', already tried' : ''}`}
                  accessibilityState={{ disabled, selected: state.chosen }}
                  disabled={disabled}
                  onPress={() => void controller.answer(option.id)}
                  style={({ pressed }) => [styles.option, styles[tone], pressed && !disabled && { backgroundColor: colors.lavender }]}
                >
                  <View style={[styles.letter, tone === 'correct' && { backgroundColor: colors.successText }, tone === 'wrong' && { backgroundColor: colors.errorText }]}>
                    <Text variant="label" style={{ color: tone === 'correct' || tone === 'wrong' ? colors.onPrimary : colors.primary }}>{LETTERS[index]}</Text>
                  </View>
                  <Text style={[{ flex: 1 }, tone === 'eliminated' && { textDecorationLine: 'line-through', color: colors.muted }]}>{option.text}</Text>
                  {tone === 'correct' ? <Icon name="checkmark-circle" color={colors.successText} /> : tone === 'wrong' ? <Icon name="close-circle" color={colors.errorText} /> : null}
                </Pressable>
              );
            })}
          </View>
          {grade ? (
            <Card>
              <Text variant="heading" style={{ color: grade.is_correct ? colors.successText : colors.errorText }} accessibilityLiveRegion="assertive">
                {grade.is_correct ? 'Correct!' : 'Not this time'}
              </Text>
              {!grade.is_correct ? <Text>The answer is: <Text variant="bodyStrong">{grade.correct_option.text}</Text></Text> : null}
              {grade.back_image ? <CardContent text="" image={grade.back_image} imageLabel="Answer photo" /> : null}
              <Button label={session.status === 'completed' ? 'See results' : 'Next question'} icon="arrow-forward" loading={pending === 'next'} onPress={() => void controller.next()} />
            </Card>
          ) : null}
        </>
      ) : (
        <Card>
          <LoadingIndicator label={session.preparing ? 'Preparing the next question…' : 'Loading…'} />
          <Button label="Check again" variant="outline" disabled={!!pending} onPress={() => void controller.refresh()} />
        </Card>
      )}
      <Button label="End session" variant="outline" disabled={!!pending} onPress={() => setConfirmCancel(true)} />
      <ConfirmDialog visible={confirmCancel} destructive title="End this session?" message="Your answers so far are kept in the deck's history."
        confirmLabel="End session" loading={pending === 'cancel'}
        onConfirm={() => { setConfirmCancel(false); void controller.transition('cancel'); }} onCancel={() => setConfirmCancel(false)} />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  option: {
    flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, padding: spacing.md,
    borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, backgroundColor: colors.surface,
  },
  plain: {},
  correct: { borderColor: colors.successLine, backgroundColor: colors.successBg, borderWidth: 2 },
  wrong: { borderColor: colors.errorLine, backgroundColor: colors.errorBg, borderWidth: 2 },
  eliminated: { opacity: 0.55 },
  letter: { width: 32, height: 32, borderRadius: radius.pill, backgroundColor: colors.lavender, alignItems: 'center', justifyContent: 'center' },
});
