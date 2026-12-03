import type { ReactElement, ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type RefreshControlProps } from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { colors, sizes, spacing } from '../theme';

export interface ScreenContainerProps {
  children: ReactNode;
  /** Scrollable content (default). Use `false` for screens that own their scrolling, e.g. a FlatList. */
  scroll?: boolean;
  /** Vertically centre the content (loading and error screens). */
  centered?: boolean;
  /** Safe-area edges to pad. Screens under a native header drop `top`. */
  edges?: Edge[];
  refreshControl?: ReactElement<RefreshControlProps>;
}

/** Safe area + keyboard avoidance + a readable max width on tablets. */
export function ScreenContainer({ children, scroll = true, centered, edges = ['top', 'bottom', 'left', 'right'], refreshControl }: ScreenContainerProps) {
  const inner = <View style={styles.content}>{children}</View>;
  const body = scroll ? (
    <ScrollView
      contentContainerStyle={[styles.scroll, centered && styles.centered]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
      refreshControl={refreshControl}
    >
      {inner}
    </ScrollView>
  ) : (
    <View style={[styles.scroll, centered && styles.centered]}>{inner}</View>
  );
  return (
    <SafeAreaView edges={edges} style={styles.screen}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {body}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  flex: { flex: 1 },
  // The website's phone layout: 16px gutters and 14px between panels.
  scroll: { flexGrow: 1, paddingHorizontal: 16, paddingTop: spacing.md, paddingBottom: spacing.xl },
  content: { width: '100%', maxWidth: sizes.maxContentWidth, alignSelf: 'center', gap: spacing.md },
  centered: { justifyContent: 'center' },
});
