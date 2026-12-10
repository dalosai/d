import { apiSend } from './client';
import type { RevealedSecret, SettingHistoryPage, SettingsSnapshot } from './settings-types';

type SettingsCall = { token?: string | null; signal?: AbortSignal };

export const settingsApi = {
  list: ({ token, signal }: SettingsCall = {}) =>
    apiSend<SettingsSnapshot>('/api/settings', { token, signal }),

  update: (key: string, value: string, { token, signal }: SettingsCall = {}) =>
    apiSend<SettingsSnapshot>('/api/settings', {
      method: 'PATCH',
      body: { key, value },
      token,
      signal,
    }),

  reveal: (key: string, { token, signal }: SettingsCall = {}) =>
    apiSend<RevealedSecret>(`/api/settings/${encodeURIComponent(key)}/secret`, { token, signal }),

  history: (
    key: string,
    args: {
      cursor?: string | null;
      limit?: number;
      token?: string | null;
      signal?: AbortSignal;
    } = {},
  ) => {
    const url = new URL(`/api/settings/${encodeURIComponent(key)}/history`, window.location.origin);
    url.searchParams.set('limit', String(args.limit ?? 20));
    if (args.cursor) {
      url.searchParams.set('cursor', args.cursor);
    }
    return apiSend<SettingHistoryPage>(`${url.pathname}${url.search}`, {
      token: args.token,
      signal: args.signal,
    });
  },
};
