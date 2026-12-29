import React from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type PressableProps,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { colors, layout, radii, spacing, typography } from '../theme';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends Omit<PressableProps, 'children' | 'style'> {
  /** 按钮文案，同时作为默认无障碍标签。 */
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  fullWidth?: boolean;
  leftIcon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
}

/**
 * 基础按钮。
 *
 * - 最小触控高度：sm=44 / md=48 / lg=52；
 * - loading 时自动禁用并声明 accessibilityState.busy；
 * - 颜色不是唯一状态线索：loading 有 spinner，disabled 有明确禁用样式 + 无障碍状态。
 */
export function Button({
  label,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  fullWidth = false,
  leftIcon,
  style,
  labelStyle,
  accessibilityLabel,
  accessibilityState,
  ...rest
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);

  const containerByVariant = {
    primary: styles.primary,
    secondary: styles.secondary,
    ghost: styles.ghost,
    danger: styles.danger,
  }[variant];

  const pressedByVariant = {
    primary: styles.pressedPrimary,
    secondary: styles.pressedSecondary,
    ghost: styles.pressedGhost,
    danger: styles.pressedDanger,
  }[variant];

  const labelByVariant = {
    primary: styles.labelPrimary,
    secondary: styles.labelSecondary,
    ghost: styles.labelGhost,
    danger: styles.labelDanger,
  }[variant];

  const sizeStyle = {
    sm: styles.sizeSm,
    md: styles.sizeMd,
    lg: styles.sizeLg,
  }[size];

  const labelSizeStyle = {
    sm: styles.labelSm,
    md: styles.labelMd,
    lg: styles.labelLg,
  }[size];

  const spinnerColor =
    variant === 'primary' || variant === 'danger' ? colors.onPrimary : colors.primary;

  return (
    <Pressable
      {...rest}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        ...accessibilityState,
        disabled: isDisabled,
        busy: loading,
      }}
      disabled={isDisabled}
      style={({ pressed }) => [
        styles.base,
        sizeStyle,
        containerByVariant,
        fullWidth && styles.fullWidth,
        pressed && !isDisabled && pressedByVariant,
        isDisabled && styles.disabled,
        style,
      ]}
    >
      {loading ? (
        <View style={styles.leading}>
          <ActivityIndicator size="small" color={spinnerColor} />
        </View>
      ) : leftIcon ? (
        <View style={styles.leading}>{leftIcon}</View>
      ) : null}
      <Text
        numberOfLines={2}
        style={[
          styles.label,
          labelSizeStyle,
          labelByVariant,
          isDisabled && styles.labelDisabled,
          labelStyle,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: radii.md,
  },
  fullWidth: {
    alignSelf: 'stretch',
  },
  sizeSm: {
    minHeight: layout.minTouchTarget,
    paddingHorizontal: spacing[3],
    borderRadius: radii.sm,
  },
  sizeMd: {
    minHeight: 48,
    paddingHorizontal: spacing[4],
  },
  sizeLg: {
    minHeight: 52,
    paddingHorizontal: spacing[5],
  },
  primary: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.borderControl,
  },
  ghost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
  },
  danger: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  pressedPrimary: {
    backgroundColor: colors.primaryPressed,
    borderColor: colors.primaryPressed,
  },
  pressedSecondary: {
    backgroundColor: colors.surfaceAlt,
  },
  pressedGhost: {
    backgroundColor: colors.primarySoft,
  },
  pressedDanger: {
    backgroundColor: colors.dangerPressed,
    borderColor: colors.dangerPressed,
  },
  disabled: {
    backgroundColor: colors.disabledBg,
    borderColor: colors.disabledBg,
  },
  label: {
    fontFamily: typography.fontFamily,
    fontWeight: typography.weights.semibold,
    textAlign: 'center',
  },
  labelSm: {
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
  },
  labelMd: {
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
  },
  labelLg: {
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
  },
  labelPrimary: {
    color: colors.onPrimary,
  },
  labelSecondary: {
    color: colors.primary,
  },
  labelGhost: {
    color: colors.primary,
  },
  labelDanger: {
    color: colors.onPrimary,
  },
  labelDisabled: {
    color: colors.disabledText,
  },
  leading: {
    marginRight: spacing[2],
  },
});
