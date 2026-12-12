import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { AUDIT_RECORDER } from '../src/audit/audit-recorder';
import type { AuditRecorder } from '../src/audit/audit-recorder';
import { MockServerManagement } from '../src/server-management/mock-server-management';
import { SERVER_MANAGEMENT } from '../src/server-management/server-management.tokens';
import { bootIntegrationApp } from './helpers/integration-app';
import { bearer, httpAgent, loginAccessToken, seedLocalUser } from './helpers/local-session';

describe('[QA-03] certificates on mock ServerManagement against PostgreSQL', () => {
  let app: INestApplication;
  let server: MockServerManagement;

  beforeAll(async () => {
    app = await bootIntegrationApp();
    server = app.get(SERVER_MANAGEMENT) as MockServerManagement;
    await seedLocalUser(app, {
      email: 'operator@example.com',
      password: 'Operator123!',
      role: 'OPERATOR',
    });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    server.reset();
  });

  it('returns 201 and a certificate.import journal row for operator import into ROOT and MY', async () => {
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');

    const root = await httpAgent(app)
      .post('/api/certificates/import')
      .set(bearer(operator))
      .send({ store: 'ROOT', derBase64: Buffer.from('qa03-root-cert').toString('base64') })
      .expect(201);
    expect(root.body.store).toBe('ROOT');

    const my = await httpAgent(app)
      .post('/api/certificates/import')
      .set(bearer(operator))
      .send({
        store: 'MY',
        derBase64: Buffer.from('qa03-user-cert').toString('base64'),
        password: 'pfx-password-not-logged',
      })
      .expect(201);
    expect(my.body.store).toBe('MY');

    const journal = await httpAgent(app)
      .get('/api/audit-events')
      .query({ action: 'certificate.import', limit: 20 })
      .set(bearer(operator))
      .expect(200);
    const thumbprints = [root.body.thumbprintSha1 as string, my.body.thumbprintSha1 as string];
    for (const thumb of thumbprints) {
      expect(
        journal.body.items.some(
          (row: { action: string; objectId: string }) =>
            row.action === 'certificate.import' && row.objectId.endsWith(thumb),
        ),
      ).toBe(true);
    }
    expect(JSON.stringify(journal.body)).not.toContain('pfx-password-not-logged');
  });

  it('does not return success when the journal writer fails during import', async () => {
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');
    const der = Buffer.from('qa03-journal-failure');
    const derBase64 = der.toString('base64');
    const thumb = createHash('sha1').update(der).digest('hex');
    const recorder = app.get<AuditRecorder>(AUDIT_RECORDER);
    const recordSpy = jest.spyOn(recorder, 'record').mockImplementation(async (event) => {
      if (event.action === 'certificate.import') {
        throw new Error('journal unavailable');
      }
    });

    const journalBefore = await httpAgent(app)
      .get('/api/audit-events')
      .query({ action: 'certificate.import', limit: 50 })
      .set(bearer(operator))
      .expect(200);

    try {
      const failed = await httpAgent(app)
        .post('/api/certificates/import')
        .set(bearer(operator))
        .send({ store: 'MY', derBase64 })
        .expect(500);
      expect(failed.body.message).toContain('Could not record certificate import in the journal');

      await httpAgent(app).get(`/api/certificates/MY/${thumb}`).set(bearer(operator)).expect(404);

      const journalAfter = await httpAgent(app)
        .get('/api/audit-events')
        .query({ action: 'certificate.import', limit: 50 })
        .set(bearer(operator))
        .expect(200);
      expect(journalAfter.body.items).toHaveLength(journalBefore.body.items.length);
    } finally {
      recordSpy.mockRestore();
    }
  });

  it('returns 403 for operator delete without calling mock deleteCertificate', async () => {
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');
    const imported = await httpAgent(app)
      .post('/api/certificates/import')
      .set(bearer(operator))
      .send({ store: 'MY', derBase64: Buffer.from('qa03-deny-delete').toString('base64') })
      .expect(201);
    const thumb = imported.body.thumbprintSha1 as string;

    const deleteSpy = jest.spyOn(server, 'deleteCertificate');

    await httpAgent(app).delete(`/api/certificates/MY/${thumb}`).set(bearer(operator)).expect(403);

    expect(deleteSpy).not.toHaveBeenCalled();
    deleteSpy.mockRestore();
  });
});
