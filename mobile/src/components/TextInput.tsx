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
  /** Keep the label for screen readers only, like the website's `sr-only` search labels. */
  hideLabel?: boolean;
}

/** Labelled input with inline validation. `secureTextEntry` adds a show/hide toggle. */
export function TextInput({ label, error, hint, secureTextEntry, onFocus, onBlur, inputRef, hideLabel, ...props }: TextInputProps) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isPassword = !!secureTextEntry;
  const border = error ? colors.errorLine : focused ? colors.inputFocus : colors.inputBorder;

  return (
    <View style={styles.wrap}>
      {hideLabel ? null : <Text variant="label" style={{ color: colors.labelInk }}>{label}</Text>}
      <View style={[styles.box, { borderColor: border, backgroundColor: focused ? colors.surface : colors.inputBg }]}>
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
            <Icon name={revealed ? 'eye-off-outline' : 'eye-outline'} size={sizes.icon} color={colors.muted} />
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
  wrap: { gap: 6 },
  // The website's input: #f6f9ff fill, #dce6f5 border, radius 17, padding 12x15; white with #7a9fde border on focus.
  box: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.input, minHeight: sizes.control },
  input: { flex: 1, color: colors.ink, paddingHorizontal: 15, paddingVertical: 10, minHeight: sizes.control - 2 },
  toggle: { width: sizes.control, height: sizes.control - 2, alignItems: 'center', justifyContent: 'center' },
});
