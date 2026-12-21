import type { ConsoleUser, CreateConsoleUser, UpdateConsoleUser } from '@cryptoarm/contracts';
import { apiSend, fetchCursorPage } from './client';

type UsersCall = { token?: string | null; signal?: AbortSignal };

export const usersApi = {
  create: (body: CreateConsoleUser, { token, signal }: UsersCall = {}) =>
    apiSend<ConsoleUser>('/api/users', { method: 'POST', body, token, signal }),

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
