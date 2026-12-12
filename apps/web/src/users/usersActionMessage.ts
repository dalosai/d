import type { TFunction } from 'i18next';
import type { ApiError } from '../api/client';

export const LAST_ACTIVE_ADMINISTRATOR_CODE = 'last_active_administrator';

function apiErrorCode(error: ApiError): string | null {
  const body = error.body;
  if (!body || typeof body !== 'object') {
    return null;
  }
  const code = (body as { code?: unknown }).code;
  return typeof code === 'string' ? code : null;
}

export function usersActionMessage(t: TFunction, error: ApiError): string {
  if (apiErrorCode(error) === LAST_ACTIVE_ADMINISTRATOR_CODE) {
    return t('users.errors.lastActiveAdministrator');
  }
  if (error.message) {
    return error.message;
  }
  return t('users.actionFailed');
}
