import React from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewProps,
  type ViewStyle,
} from 'react-native';
import { colors, radii, shadows, spacing } from '../theme';

export type CardVariant = 'default' | 'outlined' | 'subtle';

export interface CardProps extends Omit<ViewProps, 'style'> {
  children: React.ReactNode;
  onPress?: () => void;
  variant?: CardVariant;
  /** 内边距，默认 16。 */
  padding?: number;
  style?: StyleProp<ViewStyle>;
  pressedStyle?: StyleProp<ViewStyle>;
}

/**
 * 卡片容器。
 *
 * - default：白底 + 轻阴影，用于列表项/内容块；
 * - outlined：白底 + 加强边框，用于需要明确边界但不需要阴影的区域；
 * - subtle：浅灰底，用于嵌套信息块。
 */
export function Card({
  children,
  onPress,
  variant = 'default',
  padding = spacing[4],
  style,
  pressedStyle,
  accessibilityRole,
  ...rest
}: CardProps) {
  const variantStyle = {
    default: styles.default,
    outlined: styles.outlined,
    subtle: styles.subtle,
  }[variant];

  if (!onPress) {
    return (
      <View
        {...rest}
        accessibilityRole={accessibilityRole}
        style={[styles.base, variantStyle, { padding }, style]}
      >
        {children}
      </View>
    );
  }

  return (
    <Pressable
      {...rest}
      onPress={onPress}
      accessibilityRole={accessibilityRole ?? 'button'}
      style={({ pressed }) => [
        styles.base,
        variantStyle,
        { padding },
        pressed && (pressedStyle ?? styles.pressed),
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderWidth: 1,
    borderColor: colors.divider,
    borderRadius: radii.lg,
    backgroundColor: colors.surface,
  },
  default: {
    ...shadows.sm,
  },
  outlined: {
    ...shadows.none,
    borderColor: colors.borderControl,
  },
  subtle: {
    ...shadows.none,
    backgroundColor: colors.surfaceAlt,
    borderColor: 'transparent',
  },
  pressed: {
    opacity: 0.94,
  },
});
