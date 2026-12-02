import { useState } from 'react';
import { Pressable, StyleSheet, TextInput as RNTextInput, View, type TextInputProps as RNTextInputProps } from 'react-native';
import { colors, maxFontScale, radius, sizes, spacing, type } from '../theme';
import { Icon } from './Icon';
import { Text } from './Text';

/** The subset of the native input a parent needs. */
export interface InputHandle { focus: () => void; blur: () => void }

export interface TextInputProps extends Omit<RNTextInputProps, 'style'> {
  label: string;
  error?: string;
  hint?: string;
  /** Receives the native input so a parent can move focus (e.g. email -> password). */
  inputRef?: (handle: InputHandle | null) => void;
}

/** Labelled input with inline validation. `secureTextEntry` adds a show/hide toggle. */
export function TextInput({ label, error, hint, secureTextEntry, onFocus, onBlur, inputRef, ...props }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isPassword = !!secureTextEntry;
  const border = error ? colors.errorLine : focused ? colors.focus : colors.line;

  return (
    <View style={styles.wrap}>
      <Text variant="label" tone="muted">{label}</Text>
      <View style={[styles.box, { borderColor: border, borderWidth: focused || error ? 2 : 1 }]}>
        <RNTextInput
          ref={inputRef}
          accessibilityLabel={label}
          accessibilityHint={hint}
          placeholderTextColor={colors.muted}
          maxFontSizeMultiplier={maxFontScale}
          selectionColor={colors.primary}
          secureTextEntry={isPassword && !revealed}
          style={[styles.input, type.body]}
          onFocus={(e) => { setFocused(true); onFocus?.(e); }}
          onBlur={(e) => { setFocused(false); onBlur?.(e); }}
          {...props}
        />
        {isPassword ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
            onPress={() => setRevealed((v) => !v)}
            hitSlop={8}
            style={styles.toggle}
          >
            <Icon name={revealed ? 'eye-off-outline' : 'eye-outline'} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text variant="caption" tone="danger" accessibilityLiveRegion="polite">{error}</Text>
      ) : hint ? (
        <Text variant="caption" tone="muted">{hint}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.xs },
  box: { flexDirection: 'row', alignItems: 'center', backgroundColor: colors.surface, borderRadius: radius.sm, minHeight: sizes.control },
  input: { flex: 1, color: colors.ink, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, minHeight: sizes.control },
  toggle: { width: sizes.touch, height: sizes.touch, alignItems: 'center', justifyContent: 'center' },
});
