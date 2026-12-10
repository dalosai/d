import type { TFunction } from 'i18next';
import type { ApiError } from '../api/client';

const CODES = ['format', 'range', 'enum', 'too_long', 'Unknown setting'] as const;

function validationKey(code: string): string | null {
  if ((CODES as readonly string[]).includes(code)) {
    return `settings.validation.${code === 'Unknown setting' ? 'unknown' : code}`;
  }
  return null;
}

export function settingsValidationMessage(t: TFunction, error: ApiError): string {
  const key = validationKey(error.message);
  if (key) {
    return t(key);
  }
  return t('settings.validation.generic');
}
