import type { AuthProviders, AuthUser, CursorPage, LoginResponse } from '@cryptoarm/contracts';
import { getAccessToken, setAccessToken } from '../auth/accessToken';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body?: unknown,
  ) {
    super(message);
  }
}

function errorMessageFromBody(body: unknown): string | null {
  if (!body || typeof body !== 'object') {
    return null;
  }
  const message = (body as { message?: unknown }).message;
  if (typeof message === 'string' && message.length > 0) {
    return message;
  }
  if (Array.isArray(message) && message.every((part) => typeof part === 'string')) {
    return message.join(', ');
  }
  return null;
}

type ApiSendInit = {
  method?: string;
  token?: string | null;
  body?: unknown;
  signal?: AbortSignal;
  credentials?: RequestCredentials;
  /** @internal skip refresh retry */
  retried?: boolean;
  /** @internal refresh must not recurse */
  authFlow?: boolean;
};

let refreshInFlight: Promise<LoginResponse> | null = null;

async function refreshSession(signal?: AbortSignal): Promise<LoginResponse> {
  if (refreshInFlight) {
    return refreshInFlight;
  }
  refreshInFlight = (async () => {
    const response = await fetch('/api/auth/refresh', {
      method: 'POST',
      credentials: 'include',
      signal,
    });
    if (!response.ok) {
      throw new ApiError(response.statusText || 'refresh failed', response.status);
    }
    const session = (await response.json()) as LoginResponse;
    setAccessToken(session.accessToken);
    return session;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function apiSend<T>(path: string, init: ApiSendInit = {}): Promise<T> {
  const token = init.token === undefined ? getAccessToken() : init.token;
  const headers = new Headers();
  if (init.body !== undefined) {
    headers.set('content-type', 'application/json');
  }
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
  }
  const response = await fetch(path, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    signal: init.signal,
    credentials: init.credentials ?? 'include',
  });
  if (response.ok) {
    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }
  if (
    response.status === 401 &&
    token &&
    !init.retried &&
    !init.authFlow &&
    !path.startsWith('/api/auth/refresh')
  ) {
    try {
      const session = await refreshSession(init.signal);
      return apiSend<T>(path, { ...init, token: session.accessToken, retried: true });
    } catch {
      setAccessToken(null);
    }
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const detail = errorMessageFromBody(body);
  throw new ApiError((detail ?? response.statusText) || 'request failed', response.status, body);
}

export function buildCursorPageUrl(
  path: string,
  args: {
    cursor: string | null;
    limit: number;
    q?: string;
    params?: Record<string, string | undefined>;
  },
): string {
  const url = new URL(path, window.location.origin);
  url.searchParams.set('limit', String(args.limit));
  if (args.cursor) {
    url.searchParams.set('cursor', args.cursor);
  }
  if (args.q) {
    url.searchParams.set('q', args.q);
  }
  if (args.params) {
    for (const [key, value] of Object.entries(args.params)) {
      if (value !== undefined && value !== '') {
        url.searchParams.set(key, value);
      }
    }
  }
  return `${url.pathname}${url.search}`;
}

export function fetchCursorPage<T>(
  path: string,
  args: {
    cursor: string | null;
    limit: number;
    q?: string;
    params?: Record<string, string | undefined>;
    token: string | null;
    signal: AbortSignal;
  },
): Promise<CursorPage<T>> {
  return apiSend<CursorPage<T>>(buildCursorPageUrl(path, args), {
    token: args.token,
    signal: args.signal,
  });
}

export type ApiDownloadResult = {
  blob: Blob;
  headers: Headers;
};

export async function apiDownload(
  path: string,
  init: { token?: string | null; signal?: AbortSignal; retried?: boolean } = {},
): Promise<ApiDownloadResult> {
  const token = init.token === undefined ? getAccessToken() : init.token;
  const headers = new Headers();
  if (token) {
    headers.set('authorization', `Bearer ${token}`);
  }
  const response = await fetch(path, {
    method: 'GET',
    headers,
    signal: init.signal,
    credentials: 'include',
  });
  if (response.ok) {
    return { blob: await response.blob(), headers: response.headers };
  }
  if (response.status === 401 && token && !init.retried && !path.startsWith('/api/auth/refresh')) {
    try {
      const session = await refreshSession(init.signal);
      return apiDownload(path, { ...init, token: session.accessToken, retried: true });
    } catch {
      setAccessToken(null);
    }
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const detail = errorMessageFromBody(body);
  throw new ApiError((detail ?? response.statusText) || 'request failed', response.status, body);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const authApi = {
  providers: () =>
    apiSend<AuthProviders>('/api/auth/providers', { credentials: 'same-origin', authFlow: true }),
  login: (email: string, password: string) =>
    apiSend<LoginResponse>('/api/auth/login', {
      body: { email, password },
      authFlow: true,
    }),
  refresh: (signal?: AbortSignal) => refreshSession(signal),
  logout: () => apiSend<void>('/api/auth/logout', { method: 'POST', authFlow: true }),
  oidcCallback: (code: string, state: string, signal?: AbortSignal) => {
    const url = new URL('/api/auth/oidc/callback', window.location.origin);
    url.searchParams.set('code', code);
    url.searchParams.set('state', state);
    return apiSend<LoginResponse>(`${url.pathname}${url.search}`, {
      signal,
      authFlow: true,
    });
  },
  me: (token: string, signal?: AbortSignal) => apiSend<AuthUser>('/api/auth/me', { token, signal }),
  changePassword: (
    body: { currentPassword: string; newPassword: string },
    { token, signal }: { token: string; signal?: AbortSignal },
  ) =>
    apiSend<{ changed: true }>('/api/auth/password', {
      method: 'POST',
      body,
      token,
      signal,
    }),
};
