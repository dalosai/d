import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

const managementToken = process.env.MANAGEMENT_TOKEN ?? 'integration-mgmt-token-ok';

describe('management config against PostgreSQL', () => {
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
    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  function http() {
    return request(app.getHttpServer());
  }

  async function adminToken(): Promise<string> {
    const response = await http()
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);
    return response.body.accessToken as string;
  }

  it('requires the management token and long-polls after a settings write', async () => {
    await http().get('/api/management/config').expect(401);
    await http()
      .get('/api/management/config')
      .set('Authorization', 'Bearer wrong-management-token')
      .expect(401);
    await http()
      .get('/api/management/config?since=not-a-revision')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(400);
    await http()
      .get('/api/management/config?since=-1')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(400);

    const initial = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    expect(initial.body.revision).toBe(0);
    expect(initial.body.restartRequired).toContain('PORT');
    expect(initial.body.entrypointRequired).toContain('TRUSTED_LICENSE');
    expect(initial.body.values).toEqual({});

    const poll = http()
      .get('/api/management/config?since=0')
      .set('Authorization', `Bearer ${managementToken}`);

    const admin = await adminToken();
    const saved = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'PORT', value: '3041' })
      .expect(200);
    expect(saved.body.revision).toBe(1);

    const pulled = await poll.expect(200);
    expect(pulled.body.revision).toBe(1);
    expect(pulled.body.values.PORT).toBe('3041');

    const secretWrite = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'TRUSTED_LICENSE', value: 'server-license' })
      .expect(200);
    expect(secretWrite.body.revision).toBe(2);

    const secretPull = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    expect(secretPull.body.values.TRUSTED_LICENSE).toBe('server-license');
    expect(JSON.stringify(secretPull.body.items)).toBeUndefined();
  });
});
