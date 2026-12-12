import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { maskSecret } from '@cryptoarm/contracts';
import { User } from '../src/database/models/user.model';
import { bootIntegrationApp } from './helpers/integration-app';
import { bearer, httpAgent, loginAccessToken, seedLocalUser } from './helpers/local-session';
import { OidcMockProvider } from './helpers/oidc-mock-provider';

describe('[QA-01] login and permissions against PostgreSQL', () => {
  describe('local admin and operator', () => {
    let app: INestApplication;

    beforeAll(async () => {
      app = await bootIntegrationApp();
      await seedLocalUser(app, {
        email: 'operator@example.com',
        password: 'Operator123!',
        role: 'OPERATOR',
      });
    });

    afterAll(async () => {
      await app.close();
    });

    it('lets the operator read settings without secrets and returns 403 on write', async () => {
      const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');
      const admin = await loginAccessToken(app, 'admin@example.com', 'ChangeMe123!');

      await httpAgent(app)
        .patch('/api/settings')
        .set(bearer(admin))
        .send({ key: 'API_KEYS', value: 'alpha,beta' })
        .expect(200);
      await httpAgent(app)
        .patch('/api/settings')
        .set(bearer(admin))
        .send({ key: 'TRUSTED_LICENSE', value: 'license-value' })
        .expect(200);

      const operatorView = await httpAgent(app)
        .get('/api/settings')
        .set(bearer(operator))
        .expect(200);
      const apiKeys = operatorView.body.items.find(
        (item: { key: string }) => item.key === 'API_KEYS',
      );
      const license = operatorView.body.items.find(
        (item: { key: string }) => item.key === 'TRUSTED_LICENSE',
      );
      expect(apiKeys.value).toBe(maskSecret('alpha,beta'));
      expect(license.value).toBe(maskSecret('license-value'));
      expect(JSON.stringify(operatorView.body)).not.toContain('alpha,beta');
      expect(JSON.stringify(operatorView.body)).not.toContain('license-value');

      await httpAgent(app)
        .patch('/api/settings')
        .set(bearer(operator))
        .send({ key: 'PORT', value: '3037' })
        .expect(403);
      await httpAgent(app).get('/api/settings/API_KEYS/secret').set(bearer(operator)).expect(403);
    });
  });

  describe('OIDC with a mocked discovery document', () => {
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

    it('maps the system-admin claim to ADMIN and refuses an unknown permission', async () => {
      const users = app.get<typeof User>(getModelToken(User));

      const adminSession = await provider.callback(app, {
        sub: 'oidc-admin',
        email: 'Person@Example.com',
        permissions: ['operator', 'System-Admin'],
      });
      expect(adminSession.status).toBe(200);
      const created = await users.findOne({ where: { externalSubject: 'oidc-admin' } });
      expect(created?.role).toBe('ADMIN');
      expect(created?.email).toBe('person@example.com');

      const operatorSession = await provider.callback(app, {
        sub: 'oidc-operator',
        email: 'operator@oidc.example',
        permissions: ['operator'],
      });
      expect(operatorSession.status).toBe(200);
      expect((await users.findOne({ where: { externalSubject: 'oidc-operator' } }))?.role).toBe(
        'OPERATOR',
      );

      const unknown = await provider.callback(app, {
        sub: 'oidc-guest',
        email: 'guest@example.com',
        permissions: ['guest'],
      });
      expect(unknown.status).toBe(401);
      expect(await users.findOne({ where: { externalSubject: 'oidc-guest' } })).toBeNull();
    });
  });
});
