import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import request, { type Response } from 'supertest';
import { OIDC_TXN_COOKIE } from '../src/auth/oidc-cookie';
import { REFRESH_COOKIE_NAME } from '../src/auth/refresh-cookie';
import { User } from '../src/database/models/user.model';
import { bootIntegrationApp } from './helpers/integration-app';
import { OidcMockProvider } from './helpers/oidc-mock-provider';

describe('OIDC login against a mock provider', () => {
  let app: INestApplication;
  const provider = new OidcMockProvider();

  beforeAll(async () => {
    await provider.listen();
    provider.applyProcessEnv();
    app = await bootIntegrationApp(async (nest) => {
      provider.applyNestConfig(nest);
    });
  });

  afterAll(async () => {
    await app.close();
    provider.clearProcessEnv();
    await provider.close();
  });

  function http() {
    return request(app.getHttpServer());
  }

  function cookieLines(response: Response): string[] {
    const raw = response.headers['set-cookie'];
    return Array.isArray(raw) ? raw : raw ? [raw] : [];
  }

  it('redirects to the discovered authorization endpoint', async () => {
    const response = await http().get('/api/auth/oidc/start').expect(302);
    const location = new URL(response.headers.location ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(`${provider.base}/custom-authorize`);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('response_type')).toBe('code');
    expect(cookieLines(response).some((line) => line.startsWith(`${OIDC_TXN_COOKIE}=`))).toBe(true);
  });

  it('creates a session for a matched claim and rejects a foreign issuer or an unknown role', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    const both = await provider.callback(app, {
      sub: 'oidc-user',
      email: 'Person@Example.com',
      permissions: ['operator', 'System-Admin'],
    });
    expect(both.status).toBe(200);
    expect(both.body).toMatchObject({ tokenType: 'Bearer' });
    expect(cookieLines(both).some((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`))).toBe(true);
    const created = await users.findOne({ where: { externalSubject: 'oidc-user' } });
    expect(created?.role).toBe('ADMIN');
    expect(created?.email).toBe('person@example.com');
    expect(created?.passwordHash).toBeNull();
    await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${both.body.accessToken}`)
      .expect(200)
      .expect({ id: created?.id, email: 'person@example.com', role: 'ADMIN' });

    const updated = await provider.callback(app, {
      sub: 'oidc-user',
      email: 'person@example.com',
      permissions: ['operator'],
    });
    expect(updated.status).toBe(200);
    expect(await users.count({ where: { externalSubject: 'oidc-user' } })).toBe(1);
    expect((await users.findOne({ where: { externalSubject: 'oidc-user' } }))?.role).toBe(
      'OPERATOR',
    );

    const foreign = await provider.callback(
      app,
      { sub: 'evil-user', email: 'evil@example.com', permissions: ['system-admin'] },
      'https://evil.example',
    );
    expect(foreign.status).toBe(401);
    expect(cookieLines(foreign).some((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`))).toBe(
      false,
    );
    expect(await users.findOne({ where: { externalSubject: 'evil-user' } })).toBeNull();

    const unknown = await provider.callback(app, {
      sub: 'guest-user',
      email: 'guest@example.com',
      permissions: ['guest'],
    });
    expect(unknown.status).toBe(401);
    expect(await users.findOne({ where: { externalSubject: 'guest-user' } })).toBeNull();

    await http()
      .post('/api/auth/login')
      .send({ email: 'person@example.com', password: 'not-a-local-password' })
      .expect(401);
  });
});
