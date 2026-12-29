import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from './Button';
import { colors, radii, spacing, typography } from '../theme';

export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryActionLabel?: string;
  onSecondaryAction?: () => void;
  /** 可选插图；不传时使用内置的文档占位图形。 */
  icon?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * 空状态。
 *
 * - 必须有标题，建议配一句「为什么为空 + 下一步做什么」；
 * - 有恢复动作时必须给 CTA；
 * - 标题使用 header 角色，插图对读屏隐藏。
 */
export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  secondaryActionLabel,
  onSecondaryAction,
  icon,
  style,
  testID,
}: EmptyStateProps) {
  return (
    <View testID={testID} style={[styles.container, style]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={styles.glyph}
      >
        {icon ?? (
          <View style={styles.doc}>
            <View style={styles.docLine} />
            <View style={[styles.docLine, styles.docLineShort]} />
          </View>
        )}
      </View>

      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {description ? <Text style={styles.description}>{description}</Text> : null}

      {actionLabel || secondaryActionLabel ? (
        <View style={styles.actions}>
          {actionLabel ? (
            <Button label={actionLabel} onPress={onAction} fullWidth />
          ) : null}
          {secondaryActionLabel ? (
            <View style={actionLabel ? styles.secondaryButton : undefined}>
              <Button
                label={secondaryActionLabel}
                onPress={onSecondaryAction}
                variant="secondary"
                fullWidth
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    paddingHorizontal: spacing[5],
    paddingVertical: spacing[8],
  },
  glyph: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing[5],
  },
  doc: {
    width: 22,
    height: 28,
    borderWidth: 2,
    borderColor: colors.primary,
    borderRadius: radii.xs,
    paddingHorizontal: 4,
    justifyContent: 'center',
  },
  docLine: {
    height: 2,
    borderRadius: 2,
    backgroundColor: colors.primary,
    marginBottom: 4,
  },
  docLineShort: {
    width: 10,
  },
  title: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.h2,
    lineHeight: typography.lineHeights.h2,
    fontWeight: typography.weights.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  description: {
    marginTop: spacing[2],
    maxWidth: 300,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.body,
    lineHeight: typography.lineHeights.body,
    color: colors.textMuted,
    textAlign: 'center',
  },
  actions: {
    width: '100%',
    maxWidth: 320,
    marginTop: spacing[5],
  },
  secondaryButton: {
    marginTop: spacing[2],
  },
});
