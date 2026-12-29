import React from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Chip } from './Chip';
import { useI18n } from '../i18n';
import { spacing } from '../theme';

export interface LanguageSwitchProps {
  style?: StyleProp<ViewStyle>;
}

/**
 * 中文 / English 切换。
 * 放在屏幕 1 登录页头部与屏幕 8「我的」头部；切换后整个 App 的文案即时更新。
 * 需要 B 在根布局包 I18nProvider。
 */
export function LanguageSwitch({ style }: LanguageSwitchProps) {
  const { locale, setLocale, t } = useI18n();

  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={t('language.switchLabel')}
      style={[styles.container, style]}
    >
      <Chip
        label={t('language.zh')}
        variant="filter"
        selected={locale === 'zh'}
        onPress={() => setLocale('zh')}
        accessibilityLabel={t('language.switchToZh')}
      />
      <Chip
        label={t('language.enShort')}
        variant="filter"
        selected={locale === 'en'}
        onPress={() => setLocale('en')}
        accessibilityLabel={t('language.switchToEn')}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing[1],
  },
});
