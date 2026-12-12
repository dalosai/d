import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { i18n } from '../i18n';
import { LAST_ACTIVE_ADMINISTRATOR_CODE, usersActionMessage } from './usersActionMessage';

describe('usersActionMessage', () => {
  it('maps the last active administrator error code in Russian and English', async () => {
    const error = new ApiError('Conflict', 409, {
      code: LAST_ACTIVE_ADMINISTRATOR_CODE,
      message: 'The last active administrator cannot be changed',
    });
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
