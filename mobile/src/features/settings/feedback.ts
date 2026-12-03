import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import { Platform } from 'react-native';

/**
 * Study sounds and haptics, mirroring frontend/js/audio.js:
 * - page turn when a new card is saved, correct/wrong answer tones (Multiple-Choice and rooms),
 *   the room answer-lock click, the room chat pop (with its own mute), and the Pomodoro button click;
 * - plus a Pomodoro completion chime, which the website does not have (it relies on its alert).
 * Sounds never block an action: every call is fire-and-forget and failures are swallowed.
 * Players are created lazily, reused, and released on sign-out (`release`).
 */
const SOURCES = {
  pageTurn: require('../../../assets/sounds/page-turn.wav'),
  correct: require('../../../assets/sounds/correct.wav'),
  wrong: require('../../../assets/sounds/wrong.wav'),
  lock: require('../../../assets/sounds/lock.wav'),
  chatPop: require('../../../assets/sounds/chat-pop.wav'),
  complete: require('../../../assets/sounds/complete.wav'),
  timerPress: require('../../../assets/sounds/timer-press.mp3'),
} as const;

export type SoundName = keyof typeof SOURCES;
export type HapticKind = 'light' | 'selection' | 'success' | 'warning' | 'error';

const settings = { sounds: true, haptics: true, chatSounds: true };
const players = new Map<SoundName, AudioPlayer>();
let modeSet = false;
let lastChatPop = 0;

export function configureFeedback(next: Partial<typeof settings>) {
  Object.assign(settings, next);
}

function player(name: SoundName) {
  let current = players.get(name);
  if (!current) {
    current = createAudioPlayer(SOURCES[name]);
    current.volume = name === 'timerPress' ? 0.55 : 1;
    players.set(name, current);
  }
  return current;
}

export function playSound(name: SoundName) {
  if (!settings.sounds || (name === 'chatPop' && !settings.chatSounds)) return;
  if (name === 'chatPop') {
    const now = Date.now();
    if (now - lastChatPop < 400) return; // Same 0.4 s throttle as the website.
    lastChatPop = now;
  }
  try {
    if (!modeSet) {
      modeSet = true;
      // Respect the iOS silent switch and mix with the user's music, like short UI sounds should.
      void setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
    const sound = player(name);
    void sound.seekTo(0).then(() => sound.play()).catch(() => {});
  } catch { /* Sound never prevents studying. */ }
}

export function haptic(kind: HapticKind) {
  if (!settings.haptics || Platform.OS === 'web') return;
  const run = kind === 'selection' ? Haptics.selectionAsync()
    : kind === 'light' ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
      : Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success
        : kind === 'warning' ? Haptics.NotificationFeedbackType.Warning : Haptics.NotificationFeedbackType.Error);
  void run.catch(() => {});
}

/** Answer feedback: tone plus a matching haptic. */
export function answerFeedback(correct: boolean) {
  playSound(correct ? 'correct' : 'wrong');
  haptic(correct ? 'success' : 'error');
}

export function release() {
  for (const sound of players.values()) {
    try { sound.remove(); } catch { /* Already released. */ }
  }
  players.clear();
}
