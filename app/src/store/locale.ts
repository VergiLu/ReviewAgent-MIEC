import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { defaultLocale, type Locale } from '../i18n/translate';

const key = 'review-agent.locale';

export function readLocale(): Locale {
  try {
    const saved =
      Platform.OS === 'web' ? globalThis.localStorage?.getItem(key) : SecureStore.getItem(key);
    if (saved === 'zh' || saved === 'en') return saved;
  } catch {
    // Private browsing or a locked device can make preferences unavailable.
  }
  return defaultLocale;
}

export function saveLocale(locale: Locale) {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(key, locale);
    else SecureStore.setItem(key, locale);
  } catch {
    // The provider still updates the current screen.
  }
}
