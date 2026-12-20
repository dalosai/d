import { createHash } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import {
  CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
  CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
  MAX_CERTIFICATE_IMPORT_DER_BYTES,
} from '@cryptoarm/contracts';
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
    const deleteSpy = jest.spyOn(server, 'deleteCertificate');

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
      expect(deleteSpy).toHaveBeenCalledWith('MY', thumb);
    } finally {
      recordSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it('does not compensate with delete when journal fails on re-import of an existing certificate', async () => {
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');
    const derBase64 = Buffer.from('qa03-reimport-no-compensation').toString('base64');
    await httpAgent(app)
      .post('/api/certificates/import')
      .set(bearer(operator))
      .send({ store: 'ROOT', derBase64 })
      .expect(201);

    const recorder = app.get<AuditRecorder>(AUDIT_RECORDER);
    const recordSpy = jest.spyOn(recorder, 'record').mockImplementation(async (event) => {
      if (event.action === 'certificate.import') {
        throw new Error('journal unavailable');
      }
    });
    const deleteSpy = jest.spyOn(server, 'deleteCertificate');

    try {
      await httpAgent(app)
        .post('/api/certificates/import')
        .set(bearer(operator))
        .send({ store: 'ROOT', derBase64 })
        .expect(500);
      expect(deleteSpy).not.toHaveBeenCalled();
    } finally {
      recordSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it('returns 400 when import payload exceeds the DER size limit', async () => {
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');
    const der = Buffer.alloc(MAX_CERTIFICATE_IMPORT_DER_BYTES + 1, 9);
    const denied = await httpAgent(app)
      .post('/api/certificates/import')
      .set(bearer(operator))
      .send({ store: 'MY', derBase64: der.toString('base64') })
      .expect(400);
    expect(denied.body.code).toBe(CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE);
  });

  it('returns 403 for operator CA import without calling mock importCertificate', async () => {
    const operator = await loginAccessToken(app, 'operator@example.com', 'Operator123!');
    const importSpy = jest.spyOn(server, 'importCertificate');
    const deleteSpy = jest.spyOn(server, 'deleteCertificate');

    const journalBefore = await httpAgent(app)
      .get('/api/audit-events')
      .query({ action: 'certificate.import.failed', limit: 50 })
      .set(bearer(operator))
      .expect(200);

    try {
      const denied = await httpAgent(app)
        .post('/api/certificates/import')
        .set(bearer(operator))
        .send({ store: 'CA', derBase64: Buffer.from('qa03-deny-ca-import').toString('base64') })
        .expect(403);
      expect(denied.body.code).toBe(CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE);
      expect(importSpy).not.toHaveBeenCalled();
      expect(deleteSpy).not.toHaveBeenCalled();

      const journalAfter = await httpAgent(app)
        .get('/api/audit-events')
        .query({ action: 'certificate.import.failed', limit: 50 })
        .set(bearer(operator))
        .expect(200);
      expect(journalAfter.body.items).toHaveLength(journalBefore.body.items.length);
    } finally {
      importSpy.mockRestore();
      deleteSpy.mockRestore();
    }
  });

  it('lets admin import into CA', async () => {
    const admin = await loginAccessToken(app, 'admin@example.com', 'ChangeMe123!');
    const imported = await httpAgent(app)
      .post('/api/certificates/import')
      .set(bearer(admin))
      .send({ store: 'CA', derBase64: Buffer.from('qa03-admin-ca-import').toString('base64') })
      .expect(201);
    expect(imported.body.store).toBe('CA');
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

    try {
      await httpAgent(app)
        .delete(`/api/certificates/MY/${thumb}`)
        .set(bearer(operator))
        .expect(403);
      expect(deleteSpy).not.toHaveBeenCalled();
    } finally {
      deleteSpy.mockRestore();
    }
  });
});
