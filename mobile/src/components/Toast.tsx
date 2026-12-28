import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, shadows, sizes, spacing } from '../theme';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ToastTone = 'success' | 'error' | 'info';
interface ToastState { id: number; message: string; tone: ToastTone }
interface ToastApi { show: (message: string, tone?: ToastTone) => void }

const ToastContext = createContext<ToastApi | null>(null);
const DURATION_MS = 3500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<ToastState | null>(null);
  const counter = useRef(0);
  const show = useCallback((message: string, tone: ToastTone = 'info') => {
    counter.current += 1;
    setToast({ id: counter.current, message, tone });
  }, []);
  const clear = useCallback((id: number) => setToast((cur) => (cur?.id === id ? null : cur)), []);
  const api = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? <ToastView key={toast.id} toast={toast} onDone={clear} /> : null}
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>.');
  return ctx;
}

const toneStyle: Record<ToastTone, { bg: string; line: string; fg: string; icon: IconName }> = {
  success: { bg: colors.successBg, line: colors.successLine, fg: colors.successText, icon: 'checkmark-circle' },
  error: { bg: colors.errorBg, line: colors.errorLine, fg: colors.errorText, icon: 'alert-circle' },
  info: { bg: colors.infoBg, line: colors.lineStrong, fg: colors.infoText, icon: 'information-circle' },
};

function ToastView({ toast, onDone }: { toast: ToastState; onDone: (id: number) => void }) {
  const insets = useSafeAreaInsets();
  const opacity = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(opacity, { toValue: 1, duration: 160, useNativeDriver: true }).start();
    const timer = setTimeout(() => {
      Animated.timing(opacity, { toValue: 0, duration: 160, useNativeDriver: true }).start(() => onDone(toast.id));
    }, DURATION_MS);
    return () => clearTimeout(timer);
  }, [opacity, onDone, toast.id]);
  const t = toneStyle[toast.tone];
  return (
    <Animated.View pointerEvents="none" style={[styles.host, { top: insets.top + spacing.sm, left: insets.left + spacing.md, right: insets.right + spacing.md, opacity }]}>
      <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.toast, { backgroundColor: t.bg, borderColor: t.line }]}>
        <Icon name={t.icon} color={t.fg} />
        <Text variant="bodyStrong" style={{ color: t.fg, flex: 1 }}>{toast.message}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', alignItems: 'center' },
  toast: { width: '100%', maxWidth: sizes.maxContentWidth, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderWidth: 1, borderRadius: radius.md, padding: spacing.md, ...shadows.raised },
});
