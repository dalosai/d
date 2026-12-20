import {
  CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
  CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
  MAX_CERTIFICATE_IMPORT_DER_BYTES,
} from '@cryptoarm/contracts';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { DEMO_PASSWORD, DEMO_USERS } from './constants';
import { writeDemoSessionUserId } from './demoSession';
import { API_CLIENT_PATHS } from './apiClientPaths';
import { demoHandlerPatterns, demoHandlers } from './handlers';

const OPTIONAL_DEMO_PATHS = new Set(['GET /api/auth/oidc/callback']);

const server = setupServer(...demoHandlers);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  writeDemoSessionUserId(null);
});
afterAll(() => server.close());

describe('demo MSW handlers', () => {
  it('registers handlers for every API client path (except disabled OIDC in demo)', () => {
    const covered = new Set<string>(demoHandlerPatterns);
    for (const path of API_CLIENT_PATHS) {
      if (OPTIONAL_DEMO_PATHS.has(path)) {
        continue;
      }
      expect(covered.has(path), `missing demo handler for ${path}`).toBe(true);
    }
  });

  it('smoke-tests auth and settings list', async () => {
    const providers = await fetch('http://localhost/api/auth/providers');
    expect(providers.ok).toBe(true);
    const providerBody = (await providers.json()) as { oidc: boolean };
    expect(providerBody.oidc).toBe(false);

    const login = await fetch('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: DEMO_USERS.admin.email, password: DEMO_PASSWORD }),
    });
    expect(login.ok).toBe(true);
    const session = (await login.json()) as { accessToken: string };
    expect(session.accessToken).toMatch(/^demo\.v1\./);

    const settings = await fetch('http://localhost/api/settings', {
      headers: { authorization: `Bearer ${session.accessToken}` },
    });
    expect(settings.ok).toBe(true);
    const snapshot = (await settings.json()) as { items: unknown[] };
    expect(snapshot.items.length).toBeGreaterThan(0);
  });

  it('refresh succeeds after sessionStorage survives a reload', async () => {
    writeDemoSessionUserId(DEMO_USERS.admin.id);

    const refresh = await fetch('http://localhost/api/auth/refresh', { method: 'POST' });
    expect(refresh.ok).toBe(true);
    const session = (await refresh.json()) as { accessToken: string };
    expect(session.accessToken).toBe(`demo.v1.${DEMO_USERS.admin.id}`);
  });

  it('refresh returns 401 for an unknown session user id', async () => {
    writeDemoSessionUserId('00000000-0000-4000-8000-000000009999');

    const refresh = await fetch('http://localhost/api/auth/refresh', { method: 'POST' });
    expect(refresh.status).toBe(401);
  });

  it('returns stable import error codes in demo', async () => {
    const login = await fetch('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: DEMO_USERS.operator.email, password: DEMO_PASSWORD }),
    });
    const session = (await login.json()) as { accessToken: string };
    const auth = { authorization: `Bearer ${session.accessToken}` };

    const caDenied = await fetch('http://localhost/api/certificates/import', {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ store: 'CA', derBase64: 'AA==' }),
    });
    expect(caDenied.status).toBe(403);
    expect(((await caDenied.json()) as { code?: string }).code).toBe(
      CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
    );

    const adminLogin = await fetch('http://localhost/api/auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: DEMO_USERS.admin.email, password: DEMO_PASSWORD }),
    });
    const adminSession = (await adminLogin.json()) as { accessToken: string };
    const oversized = Buffer.alloc(MAX_CERTIFICATE_IMPORT_DER_BYTES + 1, 1).toString('base64');
    const tooLarge = await fetch('http://localhost/api/certificates/import', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${adminSession.accessToken}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({ store: 'ROOT', derBase64: oversized }),
    });
    expect(tooLarge.status).toBe(400);
    expect(((await tooLarge.json()) as { code?: string }).code).toBe(
      CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
    );
  });
});
