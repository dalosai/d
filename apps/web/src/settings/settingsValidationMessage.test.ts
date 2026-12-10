import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { i18n } from '../i18n';
import { settingsValidationMessage } from './settingsValidationMessage';

describe('settingsValidationMessage', () => {
  it('maps known API codes to localized copy', async () => {
    await i18n.changeLanguage('en');
    expect(settingsValidationMessage(i18n.t.bind(i18n), new ApiError('format', 400))).toContain(
      'format',
    );
    await i18n.changeLanguage('ru');
    expect(settingsValidationMessage(i18n.t.bind(i18n), new ApiError('enum', 400))).toContain(
      'допустим',
    );
  });

  it('falls back for unknown errors', async () => {
    await i18n.changeLanguage('en');
    expect(settingsValidationMessage(i18n.t.bind(i18n), new ApiError('weird', 500))).toBe(
      'Could not save the setting',
    );
  });
});
