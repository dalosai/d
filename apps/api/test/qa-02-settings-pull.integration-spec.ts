import { createHash } from 'node:crypto';
import {
  decodeSettingsEncryptionKey,
  hashSettingSecretValue,
} from '../src/settings/settings-encryption';
import type { INestApplication } from '@nestjs/common';
import type request from 'supertest';
import { bootIntegrationApp } from './helpers/integration-app';
import { bearer, httpAgent, loginAccessToken, seedLocalUser } from './helpers/local-session';

const managementToken = process.env.MANAGEMENT_TOKEN ?? 'integration-mgmt-token-ok';

function managementAuth(): { Authorization: string } {
  return { Authorization: `Bearer ${managementToken}` };
}

const CONFIG_LONG_POLL_MS = 30_000;

function integrationEncryptionKey(): Buffer {
  const raw =
    process.env.SETTINGS_ENCRYPTION_KEY ??
    'd8062649ce7b0bf3d216d8617551494ab294ee6ec1eb3716f30e0085a9c7e4fc';
  return decodeSettingsEncryptionKey(raw);
}

function startManagementLongPoll(
  app: INestApplication,
  sinceRevision: number,
): {
  promise: Promise<request.Response>;
  started: Promise<void>;
} {
  let startedResolve!: () => void;
  const started = new Promise<void>((resolve) => {
    startedResolve = resolve;
  });
  const promise = new Promise<request.Response>((resolve, reject) => {
    httpAgent(app)
      .get(`/api/management/config?since=${sinceRevision}`)
      .set(managementAuth())
      .end((error, response) => {
        if (error) {
          reject(error);
          return;
        }
        if (!response) {
          reject(new Error('long-poll response missing'));
          return;
        }
        resolve(response);
      });
    startedResolve();
  });
  return { promise, started };
}

describe('[QA-02] settings write, history, and pull contract against PostgreSQL', () => {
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

  it('increments revision, hides secret plaintext in history, and long-poll observes the write', async () => {
    const admin = await loginAccessToken(app, 'admin@example.com', 'ChangeMe123!');
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');

    const baseline = await httpAgent(app)
      .get('/api/management/config')
      .set(managementAuth())
      .expect(200);
    expect(baseline.body.revision).toBe(0);

    const longPoll = startManagementLongPoll(app, 0);
    await longPoll.started;
    const stillWaiting = await Promise.race([
      longPoll.promise.then(() => 'completed' as const),
      new Promise<'pending'>((resolve) => setTimeout(() => resolve('pending'), 250)),
    ]);
    expect(stillWaiting).toBe('pending');

    const writeStartedAt = Date.now();
    const firstWrite = await httpAgent(app)
      .patch('/api/settings')
      .set(bearer(admin))
      .send({ key: 'PORT', value: '3042' })
      .expect(200);
    expect(firstWrite.body.revision).toBe(1);

    const afterPoll = await longPoll.promise;
    const pollElapsedMs = Date.now() - writeStartedAt;
    expect(pollElapsedMs).toBeLessThan(5_000);
    expect(pollElapsedMs).toBeLessThan(CONFIG_LONG_POLL_MS);
    expect(afterPoll.status).toBe(200);
    expect(afterPoll.body.revision).toBe(1);
    expect(afterPoll.body.values.PORT).toBe('3042');

    const secretPlaintext = 'qa02-settings-pull-secret';
    const secondWrite = await httpAgent(app)
      .patch('/api/settings')
      .set(bearer(admin))
      .send({ key: 'API_KEYS', value: secretPlaintext })
      .expect(200);
    expect(secondWrite.body.revision).toBe(2);

    const history = await httpAgent(app)
      .get('/api/settings/API_KEYS/history')
      .set(bearer(operator))
      .expect(200);
    expect(history.body.items[0]).toMatchObject({
      key: 'API_KEYS',
      secret: true,
      value: null,
      valueHash: hashSettingSecretValue(secretPlaintext, integrationEncryptionKey()),
    });
    expect(history.body.items[0].valueHash).not.toBe(
      createHash('sha256').update(secretPlaintext, 'utf8').digest('hex'),
    );
    expect(JSON.stringify(history.body)).not.toContain(secretPlaintext);

    const pulled = await httpAgent(app)
      .get('/api/management/config?since=1')
      .set(managementAuth())
      .expect(200);
    expect(pulled.body.revision).toBe(2);
    expect(pulled.body.values.API_KEYS).toBe(secretPlaintext);
  });
});
