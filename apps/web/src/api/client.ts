import type { AuthProviders, AuthUser, CursorPage, LoginResponse } from '@cryptoarm/contracts';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function apiSend<T>(
  path: string,
  init: {
    method?: string;
    token?: string | null;
    body?: unknown;
    signal?: AbortSignal;
  } = {},
): Promise<T> {
  const headers = new Headers();
  if (init.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (init.token) {
    headers.set('authorization', `Bearer ${init.token}`);
  }
  const response = await fetch(path, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
  });
  if (!response.ok) {
    throw new ApiError(response.statusText || 'request failed', response.status);
  }
  return (await response.json()) as T;
}

export function fetchCursorPage<T>(
  path: string,
  args: {
    cursor: string | null;
    limit: number;
    q?: string;
    token: string | null;
    signal: AbortSignal;
  },
): Promise<CursorPage<T>> {
  const url = new URL(path, window.location.origin);
  url.searchParams.set('limit', String(args.limit));
  if (args.cursor) {
    url.searchParams.set('cursor', args.cursor);
  }
  if (args.q) {
    url.searchParams.set('q', args.q);
  }
  return apiSend<CursorPage<T>>(`${url.pathname}${url.search}`, {
    token: args.token,
    signal: args.signal,
  });
}

export const authApi = {
  providers: () => apiSend<AuthProviders>('/api/auth/providers'),
  login: (email: string, password: string) =>
    apiSend<LoginResponse>('/api/auth/login', { body: { email, password } }),
  me: (token: string, signal?: AbortSignal) => apiSend<AuthUser>('/api/auth/me', { token, signal }),
};
