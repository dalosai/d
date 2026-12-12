import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { i18n } from '../i18n';
import { usersActionMessage } from './usersActionMessage';

describe('usersActionMessage', () => {
  it('maps the last active administrator error in Russian and English', async () => {
    const error = new ApiError('The last active administrator cannot be changed', 409);
    await i18n.changeLanguage('ru');
    expect(usersActionMessage(i18n.t.bind(i18n), error)).toBe(
      'Нельзя изменить последнего активного администратора',
    );
    await i18n.changeLanguage('en');
    expect(usersActionMessage(i18n.t.bind(i18n), error)).toBe(
      'The last active administrator cannot be changed',
    );
  });
});
