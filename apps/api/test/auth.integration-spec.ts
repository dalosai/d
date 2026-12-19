import { Controller, Get, type INestApplication, UseGuards } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { Response } from 'supertest';
import request from 'supertest';
import { AUDIT_RECORDER } from '../src/audit/audit-recorder';
import { AuditEvent } from '../src/database/models/audit-event.model';
import { AppModule } from '../src/app.module';
import { AuthModule } from '../src/auth/auth.module';
import { JwtAuthGuard } from '../src/auth/jwt-auth.guard';
import { PermissionsGuard } from '../src/auth/permissions.guard';
import { REFRESH_COOKIE_NAME } from '../src/auth/refresh-cookie';
import { hashRefreshToken } from '../src/auth/refresh-token';
import { RequirePermission } from '../src/auth/require-permission.decorator';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { RefreshToken } from '../src/database/models/refresh-token.model';
import { User } from '../src/database/models/user.model';

@Controller('permission-probe')
class PermissionProbeController {
  @Get('settings-write')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermission('settings.write')
  write(): { ok: true } {
    return { ok: true };
  }
}

function refreshCookie(response: Response): { token: string; pair: string; header: string } {
  const raw = response.headers['set-cookie'];
  const lines = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const header = lines.find((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`));
  if (!header) {
    throw new Error(`refresh cookie missing in ${JSON.stringify(raw)}`);
  }
  const pair = header.split(';')[0] ?? '';
  return {
    token: decodeURIComponent(pair.slice(REFRESH_COOKIE_NAME.length + 1)),
    pair,
    header,
  };
}

describe('local session against PostgreSQL', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    const setup = createSequelize(databaseUrl);
    await setup.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    await setup.close();
    await runMigrations(databaseUrl);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule, AuthModule],
      controllers: [PermissionProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, app.get(AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function server() {
    return request(app.getHttpServer());
  }

  async function login(email = 'admin@example.com', password = 'ChangeMe123!') {
    const response = await server().post('/api/auth/login').send({ email, password }).expect(201);
    return { response, ...refreshCookie(response) };
  }

  it('rotates the refresh cookie and rejects reuse', async () => {
    const otherDevice = await login();
    const first = await login();
    expect(first.header.toLowerCase()).toContain('httponly');
    expect(first.header.toLowerCase()).toContain('path=/api/auth');
    expect(first.header.toLowerCase()).toContain('samesite=lax');
    expect(JSON.stringify(first.response.body)).not.toContain(first.token);
    expect(first.response.body).toMatchObject({ tokenType: 'Bearer', expiresIn: 900 });

    const refreshTokens = app.get<typeof RefreshToken>(getModelToken(RefreshToken));
    const stored = await refreshTokens.findOne({
      where: { tokenHash: hashRefreshToken(first.token) },
    });
    expect(stored?.tokenHash).toHaveLength(64);
    expect(stored?.tokenHash).not.toBe(first.token);

    const rotated = await server().post('/api/auth/refresh').set('Cookie', first.pair).expect(200);
    const second = refreshCookie(rotated);
    expect(second.token).not.toBe(first.token);
    await server()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${rotated.body.accessToken}`)
      .expect(200);

    const renewed = await server().post('/api/auth/refresh').set('Cookie', second.pair).expect(200);
    const third = refreshCookie(renewed);
    await server()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${renewed.body.accessToken}`)
      .expect(200);

    await server().post('/api/auth/refresh').set('Cookie', first.pair).expect(401);
    await server().post('/api/auth/refresh').set('Cookie', second.pair).expect(401);
    await server().post('/api/auth/refresh').set('Cookie', third.pair).expect(401);
    await server().post('/api/auth/refresh').expect(401);

    const other = await server()
      .post('/api/auth/refresh')
      .set('Cookie', otherDevice.pair)
      .expect(200);
    expect(refreshCookie(other).token).not.toBe(otherDevice.token);
  });

  it('rejects an expired refresh token', async () => {
    const first = await login();
    const refreshTokens = app.get<typeof RefreshToken>(getModelToken(RefreshToken));
    await refreshTokens.update(
      { expiresAt: new Date(Date.now() - 60_000) },
      { where: { tokenHash: hashRefreshToken(first.token) } },
    );
    await server().post('/api/auth/refresh').set('Cookie', first.pair).expect(401);
  });

  it('logout revokes the refresh token', async () => {
    const first = await login();
    await server().post('/api/auth/logout').set('Cookie', first.pair).expect(204);
    await server().post('/api/auth/refresh').set('Cookie', first.pair).expect(401);
    await server().post('/api/auth/logout').expect(204);
  });

  it('changes the password, revokes refresh tokens, and omits the password from the response', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'local@example.com',
      passwordHash: await argon2.hash('OldPassword1!', { type: argon2.argon2id }),
      role: 'ADMIN',
    });
    const first = await login('local@example.com', 'OldPassword1!');
    const rotated = refreshCookie(
      await server().post('/api/auth/refresh').set('Cookie', first.pair).expect(200),
    );
    const accessToken = first.response.body.accessToken as string;

    const rejected = await server()
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'wrong-password', newPassword: 'NewPassword9!' })
      .expect(401);
    expect(JSON.stringify(rejected.body)).not.toContain('wrong-password');
    expect(JSON.stringify(rejected.body)).not.toContain('NewPassword9!');
    expect(JSON.stringify(rejected.body)).not.toContain('OldPassword1!');

    const refreshTokens = app.get<typeof RefreshToken>(getModelToken(RefreshToken));
    const active = await refreshTokens.findOne({
      where: { tokenHash: hashRefreshToken(rotated.token) },
    });
    expect(active?.revokedAt).toBeNull();

    const changed = await server()
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'OldPassword1!', newPassword: 'NewPassword9!' })
      .expect(200);
    expect(changed.body).toEqual({ changed: true });
    expect(JSON.stringify(changed.body)).not.toContain('OldPassword1!');
    expect(JSON.stringify(changed.body)).not.toContain('NewPassword9!');

    await server().post('/api/auth/refresh').set('Cookie', first.pair).expect(401);
    await server().post('/api/auth/refresh').set('Cookie', rotated.pair).expect(401);
    await server()
      .post('/api/auth/login')
      .send({ email: 'local@example.com', password: 'OldPassword1!' })
      .expect(401);
    const next = await login('local@example.com', 'NewPassword9!');

    const tooShort = await server()
      .post('/api/auth/password')
      .set('Authorization', `Bearer ${next.response.body.accessToken}`)
      .send({ currentPassword: 'NewPassword9!', newPassword: 'short' })
      .expect(400);
    expect(JSON.stringify(tooShort.body)).not.toContain('NewPassword9!');
    await server()
      .post('/api/auth/password')
      .send({ currentPassword: 'x', newPassword: 'y' })
      .expect(401);
  });

  it('lets an operator read guarded lists and forbids an action without the permission', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    const operator = await login('operator@example.com', 'Operator123!');
    const auth = { Authorization: `Bearer ${operator.response.body.accessToken}` };

    await server().get('/api/settings/schema').set(auth).expect(200);
    const certificates = await server().get('/api/certificates').set(auth).expect(200);
    expect(certificates.body).toEqual({ items: [], nextCursor: null });
    const journal = await server().get('/api/audit-events').set(auth).expect(200);
    expect(journal.body).toEqual(
      expect.objectContaining({ items: expect.any(Array), nextCursor: null }),
    );
    await server().get('/api/permission-probe/settings-write').set(auth).expect(403);

    const admin = await login();
    await server()
      .get('/api/permission-probe/settings-write')
      .set('Authorization', `Bearer ${admin.response.body.accessToken}`)
      .expect(200);
    await server().get('/api/permission-probe/settings-write').expect(401);
    await server().get('/api/settings/schema').expect(401);
  });

  it('persists ip and user agent on login and rolls back refresh tokens when journal append fails', async () => {
    const refreshTokens = app.get<typeof RefreshToken>(getModelToken(RefreshToken));
    const auditEvents = app.get<typeof AuditEvent>(getModelToken(AuditEvent));
    const beforeTokens = await refreshTokens.count();

    const loggedIn = await server()
      .post('/api/auth/login')
      .set('User-Agent', 'IntegrationTest/2.0')
      .set('X-Forwarded-For', '198.51.100.77')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);

    const loginRow = await auditEvents.findOne({
      where: { action: 'auth.login' },
      order: [
        ['occurredAt', 'DESC'],
        ['id', 'DESC'],
      ],
    });
    expect(loginRow?.ip).toBe('198.51.100.77');
    expect(loginRow?.userAgent).toBe('IntegrationTest/2.0');

    const recorder = app.get(AUDIT_RECORDER);
    const spy = jest.spyOn(recorder, 'record').mockImplementationOnce(async () => {
      throw new Error('journal unavailable');
    });
    try {
      await server()
        .post('/api/auth/login')
        .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
        .expect(500);
      expect(await refreshTokens.count()).toBe(beforeTokens + 1);
    } finally {
      spy.mockRestore();
    }

    const cookie = refreshCookie(loggedIn).pair;
    await server()
      .post('/api/auth/logout')
      .set('Cookie', cookie)
      .set('User-Agent', 'IntegrationTest/2.0')
      .set('X-Forwarded-For', '198.51.100.88')
      .expect(204);
    const logoutRow = await auditEvents.findOne({
      where: { action: 'auth.logout' },
      order: [
        ['occurredAt', 'DESC'],
        ['id', 'DESC'],
      ],
    });
    expect(logoutRow?.ip).toBe('198.51.100.88');
    expect(logoutRow?.userAgent).toBe('IntegrationTest/2.0');
  });
});
