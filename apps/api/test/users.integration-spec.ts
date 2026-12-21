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

describe('console users against PostgreSQL', () => {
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

  function http() {
    return request(app.getHttpServer());
  }

  async function token(email: string, password: string): Promise<string> {
    const response = await http().post('/api/auth/login').send({ email, password }).expect(201);
    return response.body.accessToken as string;
  }

  it('lets an administrator manage users and keeps a disabled user out', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    await users.create({
      email: 'second-admin@example.com',
      passwordHash: await argon2.hash('Admin1234!', { type: argon2.argon2id }),
      role: 'ADMIN',
    });

    const operator = await token('operator@example.com', 'Operator123!');
    await http().get('/api/users').set('Authorization', `Bearer ${operator}`).expect(403);
    const operatorRow = await users.findOne({ where: { email: 'operator@example.com' } });
    await http()
      .patch(`/api/users/${operatorRow?.id}`)
      .set('Authorization', `Bearer ${operator}`)
      .send({ role: 'ADMIN' })
      .expect(403);

    const admin = await token('admin@example.com', 'ChangeMe123!');
    const page = await http()
      .get('/api/users')
      .query({ limit: 1 })
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(page.body.items).toHaveLength(1);
    expect(page.body.nextCursor).toEqual(expect.any(String));
    expect(page.body).not.toHaveProperty('page');
    expect(JSON.stringify(page.body)).not.toContain('password');

    const next = await http()
      .get('/api/users')
      .query({ limit: 10, cursor: page.body.nextCursor })
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    const emails = [...page.body.items, ...next.body.items].map(
      (item: { email: string }) => item.email,
    );
    expect(emails).toContain('admin@example.com');
    expect(new Set(emails).size).toBe(emails.length);

    const bootstrap = await users.findOne({ where: { email: 'admin@example.com' } });
    await http()
      .patch(`/api/users/${bootstrap?.id}`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ role: 'OPERATOR' })
      .expect(200);

    const remaining = await users.findOne({ where: { email: 'second-admin@example.com' } });
    const soleAdmin = await token('second-admin@example.com', 'Admin1234!');
    await http()
      .patch(`/api/users/${remaining?.id}`)
      .set('Authorization', `Bearer ${soleAdmin}`)
      .send({ role: 'OPERATOR' })
      .expect(409);
    await http()
      .patch(`/api/users/${remaining?.id}`)
      .set('Authorization', `Bearer ${soleAdmin}`)
      .send({ disabled: true })
      .expect(409);

    await http()
      .patch(`/api/users/${operatorRow?.id}`)
      .set('Authorization', `Bearer ${soleAdmin}`)
      .send({ disabled: true })
      .expect(200);
    await http()
      .post('/api/auth/login')
      .send({ email: 'operator@example.com', password: 'Operator123!' })
      .expect(401);
  });

  it('creates a user and rejects duplicate email', async () => {
    const usersModel = app.get<typeof User>(getModelToken(User));
    await usersModel.create({
      email: 'forbidden-create@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });

    const admin = await token('second-admin@example.com', 'Admin1234!');
    const created = await http()
      .post('/api/users')
      .set('Authorization', `Bearer ${admin}`)
      .send({
        email: 'new-user@example.com',
        password: 'Welcome123!',
        role: 'OPERATOR',
      })
      .expect(201);
    expect(created.body).toMatchObject({
      email: 'new-user@example.com',
      role: 'OPERATOR',
      disabled: false,
    });
    expect(created.body).toHaveProperty('id');
    expect(JSON.stringify(created.body)).not.toContain('password');

    await http()
      .post('/api/users')
      .set('Authorization', `Bearer ${admin}`)
      .send({
        email: 'new-user@example.com',
        password: 'Welcome123!',
        role: 'OPERATOR',
      })
      .expect(409);

    const operator = await token('forbidden-create@example.com', 'Operator123!');
    await http()
      .post('/api/users')
      .set('Authorization', `Bearer ${operator}`)
      .send({
        email: 'other@example.com',
        password: 'Welcome123!',
        role: 'OPERATOR',
      })
      .expect(403);

    await http()
      .post('/api/auth/login')
      .send({ email: 'new-user@example.com', password: 'Welcome123!' })
      .expect(201);
  });
});
