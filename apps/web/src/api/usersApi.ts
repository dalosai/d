import type { ConsoleUser, UpdateConsoleUser } from '@cryptoarm/contracts';
import { apiSend, fetchCursorPage } from './client';

type UsersCall = { token?: string | null; signal?: AbortSignal };

export const usersApi = {
  list: (args: {
    cursor: string | null;
    limit: number;
    token: string | null;
    signal: AbortSignal;
  }) => fetchCursorPage<ConsoleUser>('/api/users', args),

  update: (id: string, body: UpdateConsoleUser, { token, signal }: UsersCall = {}) =>
    apiSend<ConsoleUser>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body,
      token,
      signal,
    }),
};
