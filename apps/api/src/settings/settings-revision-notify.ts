import type { Transaction } from 'sequelize';

export const SETTINGS_CHANGED_CHANNEL = 'settings_changed';

export type SettingsRevisionChange = number | 'wake';

export function encodeSettingsChangedPayload(revision: number): string {
  return JSON.stringify({ revision });
}

export function parseSettingsChangedPayload(
  payload: string | undefined | null,
): SettingsRevisionChange {
  if (payload === undefined || payload === null || payload === '') {
    return 'wake';
  }
  try {
    const parsed = JSON.parse(payload) as { revision?: unknown };
    if (typeof parsed.revision === 'number' && Number.isFinite(parsed.revision)) {
      return parsed.revision;
    }
  } catch {
    // fall through
  }
  return 'wake';
}

export interface SettingsRevisionNotifyInTransaction {
  notifyInTransaction(transaction: Transaction, revision: number): Promise<void>;
}

export interface SettingsRevisionSubscribe {
  on(event: 'change', handler: (revision: SettingsRevisionChange) => void): void;
  off(event: 'change', handler: (revision: SettingsRevisionChange) => void): void;
  removeAllListeners(): void;
}
