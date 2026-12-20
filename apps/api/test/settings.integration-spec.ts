import type { INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import { createHash } from 'node:crypto';
import request from 'supertest';
import {
  decodeSettingsEncryptionKey,
  hashSettingSecretValue,
} from '../src/settings/settings-encryption';
import type { Sequelize } from 'sequelize-typescript';
import { maskSecret } from '@cryptoarm/contracts';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

function integrationEncryptionKey(): Buffer {
  const raw =
    process.env.SETTINGS_ENCRYPTION_KEY ??
    'd8062649ce7b0bf3d216d8617551494ab294ee6ec1eb3716f30e0085a9c7e4fc';
  return decodeSettingsEncryptionKey(raw);
}

describe('settings store against PostgreSQL', () => {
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

  async function token(email: string, password: string): Promise<string> {
    const response = await http().post('/api/auth/login').send({ email, password }).expect(201);
    return response.body.accessToken as string;
  }

  it('masks secrets for an operator and keeps a monotonic revision for an administrator', async () => {
    const operator = await token('operator@example.com', 'Operator123!');
    const admin = await token('admin@example.com', 'ChangeMe123!');

    const saved = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'PORT', value: '3040' })
      .expect(200);
    expect(saved.body.revision).toBe(1);
    expect(saved.body.items.find((item: { key: string }) => item.key === 'PORT').value).toBe(
      '3040',
    );

    await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'NOT_A_SETTING', value: '1' })
      .expect(400);

    const secret = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'API_KEYS', value: 'alpha,beta' })
      .expect(200);
    expect(secret.body.revision).toBe(2);
    await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'TRUSTED_LICENSE', value: 'license-value' })
      .expect(200);

    const operatorView = await http()
      .get('/api/settings')
      .set('Authorization', `Bearer ${operator}`)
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

    await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${operator}`)
      .send({ key: 'PORT', value: '3037' })
      .expect(403);
    await http()
      .get('/api/settings/API_KEYS/secret')
      .set('Authorization', `Bearer ${operator}`)
      .expect(403);

    const revealed = await http()
      .get('/api/settings/API_KEYS/secret')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(revealed.body).toEqual({ key: 'API_KEYS', value: 'alpha,beta' });

    const kept = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'API_KEYS', value: '' })
      .expect(200);
    expect(kept.body.revision).toBe(3);
    const still = await http()
      .get('/api/settings/API_KEYS/secret')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(still.body.value).toBe('alpha,beta');
  });

  it('appends immutable history with actor metadata and hides secret values', async () => {
    const operator = await token('operator@example.com', 'Operator123!');
    const admin = await token('admin@example.com', 'ChangeMe123!');

    await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'STAMP_COLOR', value: '#112233' })
      .expect(200);
    await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'API_KEYS', value: 'secret-key' })
      .expect(200);

    const history = await http()
      .get('/api/settings/STAMP_COLOR/history')
      .set('Authorization', `Bearer ${operator}`)
      .expect(200);
    expect(history.body.items).toHaveLength(1);
    expect(history.body.items[0]).toMatchObject({
      key: 'STAMP_COLOR',
      secret: false,
      value: '#112233',
      valueHash: null,
      actorEmail: 'admin@example.com',
    });
    expect(history.body.items[0].changedAt).toEqual(expect.any(String));

    const secretHistory = await http()
      .get('/api/settings/API_KEYS/history')
      .set('Authorization', `Bearer ${operator}`)
      .expect(200);
    expect(secretHistory.body.items[0]).toMatchObject({
      key: 'API_KEYS',
      secret: true,
      value: null,
      valueHash: hashSettingSecretValue('secret-key', integrationEncryptionKey()),
    });
    expect(JSON.stringify(secretHistory.body)).not.toContain('secret-key');
    expect(secretHistory.body.items[0].valueHash).not.toBe(
      createHash('sha256').update('secret-key', 'utf8').digest('hex'),
    );

    const sequelize = app.get<Sequelize>(getConnectionToken());
    await sequelize.query(
      `INSERT INTO setting_changes (setting_key, secret, value) VALUES ('PORT', false, '1')`,
    );
    await expect(
      sequelize.query(`UPDATE setting_changes SET value = '2' WHERE setting_key = 'PORT'`),
    ).rejects.toThrow(/append-only/);
  });
});
