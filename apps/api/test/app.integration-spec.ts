import type { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { Sequelize } from 'sequelize-typescript';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';

describe('API against PostgreSQL', () => {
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

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, app.get(AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health reads the database', async () => {
    const response = await request(app.getHttpServer()).get('/health').expect(200);
    expect(response.body).toEqual({ status: 'ok', db: 'up' });
  });

  it('logs in the bootstrap admin and rejects a bad password', async () => {
    const ok = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);
    expect(ok.body.tokenType).toBe('Bearer');
    expect(typeof ok.body.accessToken).toBe('string');

    const me = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${ok.body.accessToken}`)
      .expect(200);
    expect(me.body).toMatchObject({ email: 'admin@example.com', role: 'ADMIN' });

    await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'wrong-password' })
      .expect(401);
  });

  it('serves the settings catalog and empty cursor lists', async () => {
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);
    const auth = { Authorization: `Bearer ${login.body.accessToken}` };

    await request(app.getHttpServer()).get('/api/settings/schema').expect(401);
    const schema = await request(app.getHttpServer())
      .get('/api/settings/schema')
      .set(auth)
      .expect(200);
    const keys = schema.body.items.map((item: { key: string }) => item.key);
    expect(keys).toContain('TRUSTED_LICENSE');
    expect(keys).toContain('AUTH_MODE');

    const certificates = await request(app.getHttpServer())
      .get('/api/certificates?limit=20')
      .set(auth)
      .expect(200);
    expect(certificates.body).toEqual({ items: [], nextCursor: null });

    const journal = await request(app.getHttpServer())
      .get('/api/audit-events')
      .set(auth)
      .expect(200);
    expect(journal.body.items.length).toBeGreaterThan(0);
    expect(
      journal.body.items.every((row: { action: string }) => row.action.startsWith('auth.')),
    ).toBe(true);
    expect(JSON.stringify(journal.body)).not.toContain('wrong-password');
  });

  it('rejects changes to the append-only journal', async () => {
    const sequelize = app.get<Sequelize>(getConnectionToken());
    await sequelize.query(`INSERT INTO audit_events (action) VALUES ('test.ping')`);
    await expect(sequelize.query(`UPDATE audit_events SET action = 'changed'`)).rejects.toThrow(
      /append-only/,
    );
  });

  it('reports OIDC as not configured unless the client env is complete', async () => {
    const response = await request(app.getHttpServer()).get('/api/auth/providers').expect(200);
    expect(response.body).toEqual({ local: true, oidc: false });
    await request(app.getHttpServer()).get('/api/auth/oidc/start').expect(501);
  });
});
