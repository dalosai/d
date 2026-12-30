import { http, HttpResponse, type HttpHandler } from 'msw';
import type { CertStore } from '@cryptoarm/contracts';
import { demoStore } from './store';

type ApiFailure = { status: number; message: string; code?: string };

function readAuth(request: Request): string | null {
  return request.headers.get('authorization');
}

function jsonError(error: ApiFailure) {
  return HttpResponse.json(
    {
      message: error.message,
      statusCode: error.status,
      ...(error.code ? { code: error.code } : {}),
    },
    { status: error.status },
  );
}

function toResponse(result: unknown) {
  if (result instanceof HttpResponse) {
    return result;
  }
  return HttpResponse.json(result as Parameters<typeof HttpResponse.json>[0]);
}

function runHandler(work: () => unknown) {
  try {
    return toResponse(work());
  } catch (error) {
    if (error && typeof error === 'object' && 'status' in error && 'message' in error) {
      return jsonError(error as ApiFailure);
    }
    throw error;
  }
}

async function runHandlerAsync(work: () => Promise<unknown>) {
  try {
    return toResponse(await work());
  } catch (error) {
    if (error && typeof error === 'object' && 'status' in error && 'message' in error) {
      return jsonError(error as ApiFailure);
    }
    throw error;
  }
}

function parseStore(value: string | undefined): CertStore | null {
  if (value === 'ROOT' || value === 'CA' || value === 'MY') {
    return value;
  }
  return null;
}

export const demoHandlers: HttpHandler[] = [
  http.get('*/api/auth/providers', () => HttpResponse.json(demoStore.providers())),

  http.post('*/api/auth/login', async ({ request }) => {
    const body = (await request.json()) as { email?: string; password?: string };
    const result = demoStore.login(body.email ?? '', body.password ?? '');
    if (!result.ok) {
      return jsonError({ status: result.status, message: 'Invalid credentials' });
    }
    return HttpResponse.json(result.body);
  }),

  http.post('*/api/auth/refresh', () => {
    const result = demoStore.refresh();
    if (!result.ok) {
      return jsonError({ status: result.status, message: 'Unauthorized' });
    }
    return HttpResponse.json(result.body);
  }),

  http.post('*/api/auth/logout', () => {
    demoStore.logout();
    return new HttpResponse(null, { status: 204 });
  }),

  http.get('*/api/auth/me', ({ request }) => runHandler(() => demoStore.me(readAuth(request)))),

  http.post('*/api/auth/password', async ({ request }) =>
    runHandlerAsync(async () => {
      const body = (await request.json()) as {
        currentPassword?: string;
        newPassword?: string;
      };
      return demoStore.changePassword(
        readAuth(request),
        body.currentPassword ?? '',
        body.newPassword ?? '',
      );
    }),
  ),

  http.get('*/api/stats', ({ request }) => runHandler(() => demoStore.stats(readAuth(request)))),

  http.get('*/api/settings', ({ request }) =>
    runHandler(() => {
      demoStore.requirePermission(readAuth(request), 'settings.read');
      return demoStore.settingsSnapshot();
    }),
  ),

  http.patch('*/api/settings', async ({ request }) =>
    runHandlerAsync(async () => {
      const actor = readAuth(request);
      const body = (await request.json()) as { key?: string; value?: string };
      return demoStore.patchSetting(actor, body.key ?? '', body.value ?? '');
    }),
  ),

  http.get('*/api/settings/:key/secret', ({ request, params }) =>
    runHandler(() => demoStore.revealSetting(readAuth(request), String(params.key))),
  ),

  http.get('*/api/settings/:key/history', ({ request, params }) => {
    const url = new URL(request.url);
    return runHandler(() =>
      demoStore.listSettingHistory(
        readAuth(request),
        String(params.key),
        url.searchParams.get('limit'),
        url.searchParams.get('cursor'),
      ),
    );
  }),

  http.get('*/api/certificates', ({ request }) => {
    const url = new URL(request.url);
    return runHandler(() =>
      demoStore.listCertificates(
        readAuth(request),
        url.searchParams.get('limit'),
        url.searchParams.get('cursor'),
        url.searchParams.get('q'),
        url.searchParams.get('store'),
      ),
    );
  }),

  http.post('*/api/certificates/sync', ({ request }) =>
    runHandler(() => {
      readAuth(request);
      return { synced: 0, removed: 0 };
    }),
  ),

  http.post('*/api/certificates/import', async ({ request }) =>
    runHandlerAsync(async () => {
      const body = (await request.json()) as {
        store?: CertStore;
        derBase64?: string;
        password?: string;
      };
      return demoStore.importCertificate(readAuth(request), {
        store: body.store ?? 'MY',
        derBase64: body.derBase64 ?? '',
        ...(body.password !== undefined ? { password: body.password } : {}),
      });
    }),
  ),

  http.get('*/api/certificates/:store/:thumbprint', ({ request, params }) => {
    const store = parseStore(String(params.store));
    if (!store) {
      return jsonError({ status: 400, message: 'Invalid store' });
    }
    return runHandler(() =>
      demoStore.getCertificate(readAuth(request), store, String(params.thumbprint)),
    );
  }),

  http.get('*/api/certificates/:store/:thumbprint/export', ({ request, params }) => {
    const store = parseStore(String(params.store));
    if (!store) {
      return jsonError({ status: 400, message: 'Invalid store' });
    }
    return runHandler(() =>
      demoStore.exportCertificate(readAuth(request), store, String(params.thumbprint)),
    );
  }),

  http.delete('*/api/certificates/:store/:thumbprint', ({ request, params }) => {
    const store = parseStore(String(params.store));
    if (!store) {
      return jsonError({ status: 400, message: 'Invalid store' });
    }
    return runHandler(() => {
      demoStore.deleteCertificate(readAuth(request), store, String(params.thumbprint));
      return { ok: true as const };
    });
  }),

  http.post('*/api/certificates/:store/:thumbprint/revoke', ({ request, params }) => {
    const store = parseStore(String(params.store));
    if (!store) {
      return jsonError({ status: 400, message: 'Invalid store' });
    }
    return runHandler(() => {
      demoStore.revokeCertificate(readAuth(request), store, String(params.thumbprint));
      return { ok: true as const };
    });
  }),

  http.get('*/api/audit-events', ({ request }) => {
    const url = new URL(request.url);
    const filters = {
      action: url.searchParams.get('action') ?? undefined,
      actor: url.searchParams.get('actor') ?? undefined,
      objectType: url.searchParams.get('objectType') ?? undefined,
      from: url.searchParams.get('from') ?? undefined,
      to: url.searchParams.get('to') ?? undefined,
    };
    return runHandler(() =>
      demoStore.listAudit(
        readAuth(request),
        url.searchParams.get('limit'),
        url.searchParams.get('cursor'),
        filters,
      ),
    );
  }),

  http.get('*/api/audit-events/export', ({ request }) =>
    runHandler(() => {
      const csv = demoStore.exportAuditCsv(readAuth(request));
      return new HttpResponse(csv, {
        status: 200,
        headers: { 'content-type': 'text/csv; charset=utf-8' },
      });
    }),
  ),

  http.get('*/api/users', ({ request }) => {
    const url = new URL(request.url);
    return runHandler(() =>
      demoStore.listUsers(
        readAuth(request),
        url.searchParams.get('limit'),
        url.searchParams.get('cursor'),
      ),
    );
  }),

  http.post('*/api/users', async ({ request }) =>
    runHandlerAsync(async () => {
      const body = (await request.json()) as {
        email?: string;
        password?: string;
        role?: 'ADMIN' | 'OPERATOR';
      };
      return demoStore.createUser(readAuth(request), {
        email: body.email ?? '',
        password: body.password ?? '',
        role: body.role ?? 'OPERATOR',
      });
    }),
  ),

  http.patch('*/api/users/:id', async ({ request, params }) =>
    runHandlerAsync(async () => {
      const body = (await request.json()) as { role?: 'ADMIN' | 'OPERATOR'; disabled?: boolean };
      return demoStore.updateUser(readAuth(request), String(params.id), body);
    }),
  ),
];

/** Patterns registered for coverage tests (method + pathname template). */
export const demoHandlerPatterns = [
  'GET /api/auth/providers',
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  'GET /api/auth/me',
  'POST /api/auth/password',
  'GET /api/stats',
  'GET /api/settings',
  'PATCH /api/settings',
  'GET /api/settings/:key/secret',
  'GET /api/settings/:key/history',
  'GET /api/certificates',
  'POST /api/certificates/sync',
  'POST /api/certificates/import',
  'GET /api/certificates/:store/:thumbprint',
  'GET /api/certificates/:store/:thumbprint/export',
  'DELETE /api/certificates/:store/:thumbprint',
  'POST /api/certificates/:store/:thumbprint/revoke',
  'GET /api/audit-events',
  'GET /api/audit-events/export',
  'GET /api/users',
  'POST /api/users',
  'PATCH /api/users/:id',
] as const;
