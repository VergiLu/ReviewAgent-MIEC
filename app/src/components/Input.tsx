import React, { forwardRef, useState } from 'react';
import {
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, radii, spacing, typography } from '../theme';
import { useI18n } from '../i18n';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  /** 可见标签，同时用于默认无障碍标签。 */
  label: string;
  helperText?: string;
  error?: string | null;
  required?: boolean;
  leftAccessory?: React.ReactNode;
  rightAccessory?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
}

/**
 * 表单输入框。
 *
 * - 错误通过「边框变红 + 带“！”的错误文字 + accessibilityHint」三重表达，不只依赖颜色；
 * - 错误/帮助文字使用 live region，便于屏幕阅读器播报；
 * - 内部 TextInput 可 ref，直接交给 React Hook Form 的 Controller 使用。
 */
export const Input = forwardRef<TextInput, InputProps>(function Input(
  {
    label,
    helperText,
    error,
    required = false,
    leftAccessory,
    rightAccessory,
    containerStyle,
    inputStyle,
    editable = true,
    multiline,
    onFocus,
    onBlur,
    accessibilityLabel,
    accessibilityHint,
    accessibilityState,
    ...rest
  }: InputProps,
  ref,
) {
  const [focused, setFocused] = useState(false);
  const hasError = Boolean(error);
  const { t } = useI18n();

  const handleFocus: NonNullable<TextInputProps['onFocus']> = (event) => {
    setFocused(true);
    onFocus?.(event);
  };

  const handleBlur: NonNullable<TextInputProps['onBlur']> = (event) => {
    setFocused(false);
    onBlur?.(event);
  };

  return (
    <View style={[styles.container, containerStyle]}>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{label}</Text>
        {required ? (
          <Text style={styles.required} accessibilityLabel={t('common.required')}>
            {' '}
            *
          </Text>
        ) : null}
      </View>

      <View
        style={[
          styles.field,
          focused && !hasError && styles.fieldFocused,
          hasError && styles.fieldError,
          !editable && styles.fieldDisabled,
          multiline && styles.fieldMultiline,
        ]}
      >
        {leftAccessory ? <View style={styles.accessory}>{leftAccessory}</View> : null}
        <TextInput
          ref={ref}
          {...rest}
          editable={editable}
          multiline={multiline}
          onFocus={handleFocus}
          onBlur={handleBlur}
          style={[
            styles.input,
            Platform.OS === 'web' && ({ outlineStyle: 'none' } as TextStyle),
            multiline && styles.multiline,
            inputStyle,
          ]}
          placeholderTextColor={colors.textPlaceholder}
          selectionColor={colors.primary}
          accessibilityLabel={
            accessibilityLabel ?? `${label}${required ? t('common.requiredSuffix') : ''}`
          }
          accessibilityHint={accessibilityHint ?? error ?? helperText}
          accessibilityState={{
            ...accessibilityState,
            disabled: editable === false,
          }}
        />
        {rightAccessory ? <View style={styles.accessory}>{rightAccessory}</View> : null}
      </View>

      {error ? (
        <Text style={styles.errorText} accessibilityRole="alert" accessibilityLiveRegion="polite">
          {`！${error}`}
        </Text>
      ) : helperText ? (
        <Text style={styles.helperText}>{helperText}</Text>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    width: '100%',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginBottom: 6,
  },
  label: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    fontWeight: typography.weights.semibold,
    color: colors.text,
  },
  required: {
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    fontWeight: typography.weights.bold,
    color: colors.danger,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 48,
    paddingHorizontal: spacing[3],
    borderWidth: 1,
    borderColor: colors.borderControl,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
  },
  fieldFocused: {
    borderColor: colors.focus,
    borderWidth: 2,
    paddingHorizontal: spacing[3] - 1,
  },
  fieldError: {
    borderColor: colors.danger,
    borderWidth: 2,
    paddingHorizontal: spacing[3] - 1,
  },
  fieldDisabled: {
    backgroundColor: colors.background,
    borderColor: colors.divider,
  },
  fieldMultiline: {
    alignItems: 'flex-start',
    paddingVertical: spacing[3],
  },
  accessory: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing[1],
  },
  input: {
    flex: 1,
    minHeight: 46,
    paddingVertical: 0,
    paddingHorizontal: 0,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    color: colors.text,
  },
  multiline: {
    minHeight: 90,
    textAlignVertical: 'top',
    paddingTop: 0,
  },
  helperText: {
    marginTop: 6,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    color: colors.textMuted,
  },
  errorText: {
    marginTop: 6,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.caption,
    lineHeight: typography.lineHeights.caption,
    fontWeight: typography.weights.medium,
    color: colors.danger,
  },
});
