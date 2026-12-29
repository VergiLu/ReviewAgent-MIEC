import { en } from './en';
import { zh, type TranslationKey } from './zh';

export type Locale = 'zh' | 'en';
export const locales: Locale[] = ['zh', 'en'];
export const defaultLocale: Locale = 'zh';

export type TranslateParams = Record<string, string | number>;
export type TFunction = (key: TranslationKey, params?: TranslateParams) => string;

const dictionaries = { zh, en } as const;

export function translate(
  locale: Locale,
  key: TranslationKey,
  params?: TranslateParams,
): string {
  const dictionary = dictionaries[locale] ?? dictionaries.zh;
  const template = dictionary[key] ?? zh[key];

  if (!params) return template;

  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    return value === undefined ? match : String(value);
  });
}
