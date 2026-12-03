import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { describeError, isApiError } from '../../api/errors';
import { useApi, useInvalidate } from '../../api/hooks';
import { BottomSheet, Button, Notice, SegmentedControl, Text, TextInput } from '../../components';
import { spacing } from '../../theme';
import { validateTiming, type StudyMode } from '../flashcards/logic';
import { saveTiming } from './timing';

/**
 * The website's study dialog: choose Classic or Multiple-Choice and an optional time limit, then start a
 * server session. Grading, scheduling and AI preparation all stay on the server.
 */
export function StudyOptionsSheet({ deckId, sharedToken, visible, onClose, initialMode = 'classic' }: {
  /** Your own deck, or a public/unlisted deck by its share token (website: chooseSharedStudy). */
  deckId?: number; sharedToken?: string; visible: boolean; onClose: () => void; initialMode?: StudyMode;
}) {
  const router = useRouter();
  const { api, userId } = useApi();
  const invalidate = useInvalidate();
  const [studyType, setStudyType] = useState<StudyMode>(initialMode);
  const [mode, setMode] = useState<'unlimited' | 'timed'>('unlimited');
  const [scope, setScope] = useState<'question' | 'deck'>('question');
  const [amount, setAmount] = useState('30');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = useRef(visible);
  open.current = visible;

  useEffect(() => { if (visible) { setStudyType(initialMode); setError(null); } }, [visible, initialMode]);

  const multiple = studyType === 'multiple-choice';
  const rule = scope === 'deck' ? 'When time runs out, the session ends.'
    : multiple ? 'When time runs out, the question is skipped.' : 'When time runs out, the answer is revealed.';

  async function start() {
    if (pending) return;
    let timing;
    try { timing = validateTiming(mode, scope, amount); } catch (failure) { setError((failure as Error).message); return; }
    if (sharedToken && !multiple) {
      // Shared Classic is local practice with no server session, exactly as on the website.
      onClose();
      router.push({ pathname: '/shared-practice/[token]', params: {
        token: sharedToken, ...(timing.mode === 'timed' ? { scope: timing.scope, seconds: String(timing.seconds) } : {}),
      } });
      return;
    }
    setPending(true);
    setError(null);
    try {
      const path = sharedToken ? `/api/shared/decks/${encodeURIComponent(sharedToken)}/multiple-choice`
        : `/api/decks/${deckId}/${multiple ? 'multiple-choice' : 'study'}`;
      const body = multiple && timing.mode === 'timed' ? { scope: timing.scope, seconds: timing.seconds } : undefined;
      const session = await api.post<{ id: string }>(path, body);
      if (!open.current) {
        // Closed while starting: end the new session rather than leave it running unseen.
        const exit = multiple ? `/api/multiple-choice/${session.id}/cancel` : `/api/study/${session.id}/exit`;
        void api.post(exit).catch(() => {});
        return;
      }
      if (!multiple) await saveTiming(userId, session.id, timing);
      invalidate('decks');
      onClose();
      router.push({ pathname: multiple ? '/multiple-choice/[id]' : '/study/[id]', params: { id: session.id, ...(sharedToken ? { shared: sharedToken } : {}) } });
    } catch (failure) {
      setError(multiple && isApiError(failure) && failure.kind === 'network'
        ? (sharedToken ? 'Could not confirm the new session. Try again shortly.' : 'Could not confirm the new session. Check Previous Session on your deck before trying again.')
        : describeError(failure));
    } finally {
      setPending(false);
    }
  }

  return (
    <BottomSheet visible={visible} onClose={() => !pending && onClose()} title="Study options">
      <SegmentedControl label="Study mode" value={studyType} onChange={setStudyType} options={[
        { value: 'classic', label: 'Classic' }, { value: 'multiple-choice', label: 'Multiple-Choice' },
      ]} />
      <Text variant="caption" tone="muted">
        {multiple ? 'Pick the right answer from four choices. Choices are prepared by Queezo’s AI on the server.' : 'Reveal each answer, then rate how well you knew it.'}
      </Text>
      <SegmentedControl label="Timing" value={mode} onChange={setMode} options={[
        { value: 'unlimited', label: 'Unlimited' }, { value: 'timed', label: 'Timed' },
      ]} />
      {mode === 'timed' ? (
        <View style={{ gap: spacing.sm }}>
          <SegmentedControl label="Time limit applies to" value={scope} onChange={(next) => { setScope(next); setAmount(next === 'deck' ? '10' : '30'); }} options={[
            { value: 'question', label: 'Per question' }, { value: 'deck', label: 'Whole deck' },
          ]} />
          <TextInput
            label={scope === 'deck' ? 'Minutes (1–180)' : 'Seconds (1–3600)'}
            value={amount}
            onChangeText={setAmount}
            keyboardType="number-pad"
            maxLength={4}
          />
          <Text variant="caption" tone="muted">{rule}</Text>
        </View>
      ) : null}
      <Notice message={error} />
      <Button label={pending ? 'Starting…' : 'Start studying'} icon="play" loading={pending} onPress={() => void start()} />
      <Button label="Cancel" variant="outline" disabled={pending} onPress={onClose} />
    </BottomSheet>
  );
}
