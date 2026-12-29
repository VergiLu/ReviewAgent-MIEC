import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Button } from './Button';
import { colors, radii, spacing, typography } from '../theme';
import { useI18n } from '../i18n';

export type ErrorBannerTone = 'error' | 'warning' | 'info';

export interface ErrorBannerProps {
  message: string;
  title?: string;
  tone?: ErrorBannerTone;
  onRetry?: () => void;
  retryLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const palettes = {
  error: {
    background: colors.dangerSoft,
    foreground: colors.danger,
    glyph: '!',
  },
  warning: {
    background: colors.warningSoft,
    foreground: colors.warning,
    glyph: '!',
  },
  info: {
    background: colors.infoSoft,
    foreground: colors.info,
    glyph: 'i',
  },
} as const;

/**
 * 错误 / 警告提示条。
 *
 * - 带图标与标题文字，状态不只依赖底色；
 * - 消息使用 alert 角色 + live region；
 * - 提供 onRetry 时展示「重试」按钮，失败态必须给用户恢复路径。
 */
export function ErrorBanner({
  message,
  title,
  tone = 'error',
  onRetry,
  retryLabel,
  style,
  testID,
}: ErrorBannerProps) {
  const { t } = useI18n();
  const palette = palettes[tone];
  const defaultTitle =
    tone === 'error'
      ? t('errorBanner.titleError')
      : tone === 'warning'
        ? t('errorBanner.titleWarning')
        : t('errorBanner.titleInfo');
  const resolvedRetryLabel = retryLabel ?? t('common.retry');

  return (
    <View
      testID={testID}
      accessibilityLiveRegion="polite"
      style={[styles.container, { backgroundColor: palette.background }, style]}
    >
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[styles.glyph, { backgroundColor: palette.foreground }]}
      >
        <Text style={styles.glyphText}>{palette.glyph}</Text>
      </View>

      <View style={styles.content}>
        <Text style={[styles.title, { color: palette.foreground }]}>
          {title ?? defaultTitle}
        </Text>
        <Text accessibilityRole="alert" style={styles.message}>
          {message}
        </Text>
        {onRetry ? (
          <View style={styles.retry}>
            <Button
              label={resolvedRetryLabel}
              onPress={onRetry}
              variant="secondary"
              size="sm"
            />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: spacing[3],
    borderRadius: radii.md,
  },
  glyph: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
    marginRight: spacing[2],
  },
  glyphText: {
    color: colors.onPrimary,
    fontSize: 13,
    lineHeight: 16,
    fontWeight: typography.weights.bold,
  },
  content: {
    flex: 1,
  },
  title: {
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    fontWeight: typography.weights.semibold,
  },
  message: {
    marginTop: 2,
    fontFamily: typography.fontFamily,
    fontSize: typography.sizes.label,
    lineHeight: typography.lineHeights.label,
    color: colors.text,
  },
  retry: {
    marginTop: spacing[2],
    alignItems: 'flex-start',
  },
});
