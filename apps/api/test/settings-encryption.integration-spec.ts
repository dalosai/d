import type { INestApplication } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import type { Sequelize } from 'sequelize-typescript';
import { createHash } from 'node:crypto';
import {
  decodeSettingsEncryptionKey,
  ENCRYPTED_VALUE_PREFIX,
  hashSettingSecretValue,
} from '../src/settings/settings-encryption';
import { AppModule } from '../src/app.module';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

const managementToken = process.env.MANAGEMENT_TOKEN ?? 'integration-mgmt-token-ok';

function integrationEncryptionKey(): Buffer {
  const raw =
    process.env.SETTINGS_ENCRYPTION_KEY ??
    'd8062649ce7b0bf3d216d8617551494ab294ee6ec1eb3716f30e0085a9c7e4fc';
  return decodeSettingsEncryptionKey(raw);
}

describe('secret settings encryption at rest', () => {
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

  it('stores ciphertext in Postgres and returns plaintext on management pull', async () => {
    const admin = await adminToken();
    const secretPlaintext = 'at-rest-secret-value-42';

    await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'API_KEYS', value: secretPlaintext })
      .expect(200);

    const sequelize = app.get<Sequelize>(getConnectionToken());
    const [rows] = (await sequelize.query(
      `SELECT value FROM setting_values WHERE key = 'API_KEYS'`,
    )) as [Array<{ value: string }>, unknown];
    expect(rows).toHaveLength(1);
    expect(rows[0].value).toMatch(new RegExp(`^${ENCRYPTED_VALUE_PREFIX}:`));
    expect(rows[0].value).not.toContain(secretPlaintext);

    const [changeRows] = (await sequelize.query(
      `SELECT value, value_hash FROM setting_changes WHERE setting_key = 'API_KEYS' ORDER BY changed_at DESC LIMIT 1`,
    )) as [Array<{ value: string | null; value_hash: string }>, unknown];
    expect(changeRows).toHaveLength(1);
    expect(changeRows[0].value).toBeNull();
    expect(changeRows[0].value_hash).toBe(
      hashSettingSecretValue(secretPlaintext, integrationEncryptionKey()),
    );
    expect(changeRows[0].value_hash).not.toBe(
      createHash('sha256').update(secretPlaintext, 'utf8').digest('hex'),
    );

    const pulled = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    expect(pulled.body.values.API_KEYS).toBe(secretPlaintext);
  });

  it('reads legacy plaintext secrets until the next write', async () => {
    const admin = await adminToken();
    const legacy = 'legacy-plaintext-secret';
    const sequelize = app.get<Sequelize>(getConnectionToken());
    await sequelize.query(
      `INSERT INTO setting_values (key, value) VALUES ('TRUSTED_LICENSE', :value)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
      { replacements: { value: legacy } },
    );

    const revealed = await http()
      .get('/api/settings/TRUSTED_LICENSE/secret')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(revealed.body.value).toBe(legacy);

    const pulled = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    expect(pulled.body.values.TRUSTED_LICENSE).toBe(legacy);
  });

  it('returns legacy SHA-256 value_hash rows in history without rewriting them', async () => {
    const operator = await http()
      .post('/api/auth/login')
      .send({ email: 'operator@example.com', password: 'Operator123!' })
      .expect(201);
    const operatorToken = operator.body.accessToken as string;
    const legacyHash = createHash('sha256').update('old-secret', 'utf8').digest('hex');
    const sequelize = app.get<Sequelize>(getConnectionToken());
    await sequelize.query(
      `INSERT INTO setting_changes (setting_key, secret, value, value_hash)
       VALUES ('API_KEYS', true, NULL, :valueHash)`,
      { replacements: { valueHash: legacyHash } },
    );

    const history = await http()
      .get('/api/settings/API_KEYS/history')
      .set('Authorization', `Bearer ${operatorToken}`)
      .expect(200);
    expect(history.body.items[0].valueHash).toBe(legacyHash);
    expect(history.body.items[0].value).toBeNull();
    expect(JSON.stringify(history.body)).not.toContain('old-secret');
  });
});
