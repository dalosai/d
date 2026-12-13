import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import * as argon2 from 'argon2';
import type { Response } from 'supertest';
import { REFRESH_COOKIE_NAME } from '../src/auth/refresh-cookie';
import { User } from '../src/database/models/user.model';
import { bootIntegrationApp } from './helpers/integration-app';
import { bearer, httpAgent, loginAccessToken, seedLocalUser } from './helpers/local-session';

function refreshCookie(response: Response): { pair: string } {
  const raw = response.headers['set-cookie'];
  const lines = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const header = lines.find((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`));
  if (!header) {
    throw new Error(`refresh cookie missing in ${JSON.stringify(raw)}`);
  }
  const pair = header.split(';')[0] ?? '';
  return { pair };
}

describe('JWT auth revalidates role and status from the database', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await bootIntegrationApp();
    await seedLocalUser(app, {
      email: 'second-admin@example.com',
      password: 'Admin1234!',
      role: 'ADMIN',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('drops admin permissions after demotion and rejects a disabled account', async () => {
    const staleAccessToken = await loginAccessToken(app, 'admin@example.com', 'ChangeMe123!');
    const managingAdmin = await loginAccessToken(app, 'second-admin@example.com', 'Admin1234!');

    const users = app.get<typeof User>(getModelToken(User));
    const demoted = await users.findOne({ where: { email: 'admin@example.com' } });
    await httpAgent(app)
      .patch(`/api/users/${demoted?.id}`)
      .set(bearer(managingAdmin))
      .send({ role: 'OPERATOR' })
      .expect(200);

    await httpAgent(app)
      .patch('/api/settings')
      .set(bearer(staleAccessToken))
      .send({ key: 'PORT', value: '3038' })
      .expect(403);

    await users.create({
      email: 'disable-me@example.com',
      passwordHash: await argon2.hash('Disable123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    const disabledToken = await loginAccessToken(app, 'disable-me@example.com', 'Disable123!');
    const disabledRow = await users.findOne({ where: { email: 'disable-me@example.com' } });
    await httpAgent(app)
      .patch(`/api/users/${disabledRow?.id}`)
      .set(bearer(managingAdmin))
      .send({ disabled: true })
      .expect(200);

    await httpAgent(app).get('/api/settings/schema').set(bearer(disabledToken)).expect(401);
  });

  it('rejects refresh for a disabled user', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'refresh-disabled@example.com',
      passwordHash: await argon2.hash('Refresh123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    const login = await httpAgent(app)
      .post('/api/auth/login')
      .send({ email: 'refresh-disabled@example.com', password: 'Refresh123!' })
      .expect(201);
    const cookie = refreshCookie(login);
    const managingAdmin = await loginAccessToken(app, 'second-admin@example.com', 'Admin1234!');
    const row = await users.findOne({ where: { email: 'refresh-disabled@example.com' } });
    await httpAgent(app)
      .patch(`/api/users/${row?.id}`)
      .set(bearer(managingAdmin))
      .send({ disabled: true })
      .expect(200);

    await httpAgent(app).post('/api/auth/refresh').set('Cookie', cookie.pair).expect(401);
  });
});
