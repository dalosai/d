export const SUPPORTED_LOCALES = [
  { code: 'ru' as const, labelKey: 'lang.ru' },
  { code: 'en' as const, labelKey: 'lang.en' },
] as const;

export type SupportedLocaleCode = (typeof SUPPORTED_LOCALES)[number]['code'];
