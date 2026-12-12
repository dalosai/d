import type { TFunction } from 'i18next';
import type { ApiError } from '../api/client';

const LAST_ACTIVE_ADMINISTRATOR = 'The last active administrator cannot be changed';

export function usersActionMessage(t: TFunction, error: ApiError): string {
  if (error.message === LAST_ACTIVE_ADMINISTRATOR) {
    return t('users.errors.lastActiveAdministrator');
  }
  if (error.message) {
    return error.message;
  }
  return t('users.actionFailed');
}
