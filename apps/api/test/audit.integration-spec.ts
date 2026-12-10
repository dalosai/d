import { getConnectionToken } from '@nestjs/sequelize';
import { type INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { Sequelize } from 'sequelize-typescript';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditService } from '../src/audit/audit.service';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

describe('immutable journal', () => {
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
      imports: [AppModule],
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

  async function adminToken(): Promise<string> {
    const login = await server()
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);
    return login.body.accessToken as string;
  }

  it('records distinct login outcomes without passwords and verifies the hash chain', async () => {
    const before = await server()
      .get('/api/audit-events?action=auth.login.failed&limit=50')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    const failedBefore = before.body.items.length;

    await server()
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'definitely-wrong' })
      .expect(401);

    const failed = await server()
      .get('/api/audit-events?action=auth.login.failed&limit=50')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    expect(failed.body.items.length).toBeGreaterThan(failedBefore);
    const latestFailed = failed.body.items[0];
    expect(latestFailed.action).toBe('auth.login.failed');
    expect(JSON.stringify(latestFailed)).not.toContain('definitely-wrong');

    const logins = await server()
      .get('/api/audit-events?action=auth.login&limit=5')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    expect(logins.body.items.some((row: { action: string }) => row.action === 'auth.login')).toBe(
      true,
    );

    await expect(app.get(AuditService).verifyHashChain()).resolves.toEqual({ ok: true });
  });

  it('requires authentication and journal.read for the journal list', async () => {
    await server().get('/api/audit-events').expect(401);

    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    const operator = await server()
      .post('/api/auth/login')
      .send({ email: 'operator@example.com', password: 'Operator123!' })
      .expect(201);
    const journal = await server()
      .get('/api/audit-events?limit=5')
      .set('Authorization', `Bearer ${operator.body.accessToken}`)
      .expect(200);
    expect(journal.body.items.length).toBeGreaterThan(0);
    for (let i = 1; i < journal.body.items.length; i += 1) {
      const prev = journal.body.items[i - 1].occurredAt as string;
      const cur = journal.body.items[i].occurredAt as string;
      expect(prev >= cur).toBe(true);
    }
  });

  it('rejects truncate on audit_events and setting_changes', async () => {
    const sequelize = app.get<Sequelize>(getConnectionToken());
    await expect(sequelize.query('TRUNCATE audit_events')).rejects.toThrow(/truncated|truncate/i);
    await expect(sequelize.query('TRUNCATE setting_changes')).rejects.toThrow(
      /truncated|truncate/i,
    );
  });
});
