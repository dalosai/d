import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { bootIntegrationApp } from './helpers/integration-app';
import { bearer, httpAgent, loginAccessToken, seedLocalUser } from './helpers/local-session';

const managementToken = process.env.MANAGEMENT_TOKEN ?? 'integration-mgmt-token-ok';

function managementAuth(): { Authorization: string } {
  return { Authorization: `Bearer ${managementToken}` };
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

    const longPoll = httpAgent(app).get('/api/management/config?since=0').set(managementAuth());

    const firstWrite = await httpAgent(app)
      .patch('/api/settings')
      .set(bearer(admin))
      .send({ key: 'PORT', value: '3042' })
      .expect(200);
    expect(firstWrite.body.revision).toBe(1);

    const afterPoll = await longPoll.expect(200);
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
      valueHash: createHash('sha256').update(secretPlaintext, 'utf8').digest('hex'),
    });
    expect(JSON.stringify(history.body)).not.toContain(secretPlaintext);

    const pulled = await httpAgent(app)
      .get('/api/management/config?since=1')
      .set(managementAuth())
      .expect(200);
    expect(pulled.body.revision).toBe(2);
    expect(pulled.body.values.API_KEYS).toBe(secretPlaintext);
  });
});
