import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { defaultLocale, translate, type Locale, type TFunction } from './translate';

export interface I18nContextValue {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: TFunction;
}

const I18nContext = createContext<I18nContextValue>({
  locale: defaultLocale,
  setLocale: () => undefined,
  t: (key, params) => translate(defaultLocale, key, params),
});

export interface I18nProviderProps {
  initialLocale?: Locale;
  /** B 的根布局可以把语言偏好接入 store / SecureStore。 */
  onLocaleChange?: (locale: Locale) => void;
  children: React.ReactNode;
}

/**
 * 应用根节点需要包一层 I18nProvider（B 的 _layout.tsx）。
 * 不包时组件仍可用，但会固定为中文，LanguageSwitch 不会生效。
 */
export function I18nProvider({
  initialLocale = defaultLocale,
  onLocaleChange,
  children,
}: I18nProviderProps) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale);

  const setLocale = useCallback(
    (next: Locale) => {
      setLocaleState(next);
      onLocaleChange?.(next);
    },
    [onLocaleChange],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      setLocale,
      t: (key, params) => translate(locale, key, params),
    }),
    [locale, setLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
