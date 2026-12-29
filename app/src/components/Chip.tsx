import React from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import {
  chipTones,
  colors,
  layout,
  radii,
  spacing,
  typography,
  type ChipTone,
} from '../theme';

export type ChipVariant = 'status' | 'filter';

export interface ChipProps {
  label: string;
  /** status 变体使用；filter 变体只用 selected 决定颜色。 */
  tone?: ChipTone;
  variant?: ChipVariant;
  selected?: boolean;
  onPress?: () => void;
  disabled?: boolean;
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
  testID?: string;
}

/**
 * 标签 / 筛选芯片。
 *
 * - status：不可点击，用于考试倒计时、来源页码、掌握度等状态；
 * - filter：可点击，最小 44×44，带 selected 无障碍状态；
 * - 状态芯片始终带文字，不只靠颜色区分。
 */
export function Chip({
  label,
  tone = 'neutral',
  variant = 'status',
  selected = false,
  onPress,
  disabled = false,
  icon,
  style,
  accessibilityLabel,
  testID,
}: ChipProps) {
  const isFilter = variant === 'filter';
  const palette = isFilter
    ? selected
      ? chipTones.primary
      : chipTones.neutral
    : chipTones[tone];

  const content = (
    <>
      {icon ? <View style={styles.icon}>{icon}</View> : null}
      <Text style={[styles.label, { color: palette.foreground }]}>{label}</Text>
    </>
  );

  if (!onPress) {
    return (
      <View
        accessible
        accessibilityRole="text"
        accessibilityLabel={accessibilityLabel ?? label}
        testID={testID}
        style={[
          styles.base,
          { backgroundColor: palette.background },
          isFilter && !selected && styles.filterBorder,
          style,
        ]}
      >
        {content}
      </View>
    );
  }

  return (
    <Pressable
      accessible
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        selected: isFilter ? selected : undefined,
        disabled,
      }}
      disabled={disabled}
      onPress={onPress}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        styles.pressable,
        { backgroundColor: palette.background },
        isFilter && !selected && styles.filterBorder,
        pressed && !disabled && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    minHeight: 28,
    paddingHorizontal: spacing[3] - 2,
    paddingVertical: spacing[1],
    borderWidth: 1,
    borderColor: 'transparent',
    borderRadius: radii.full,
  },
  pressable: {
    minHeight: layout.minTouchTarget,
    minWidth: layout.minTouchTarget,
    paddingVertical: spacing[2],
  },
  filterBorder: {
    borderColor: colors.border,
  },
  icon: {
    marginRight: spacing[1],
  },
  label: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    fontWeight: typography.weights.semibold,
  },
  pressed: {
    opacity: 0.86,
  },
  disabled: {
    opacity: 0.5,
  },
});
