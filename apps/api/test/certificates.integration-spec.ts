import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { CertificatesService } from '../src/certificates/certificates.service';
import { MockServerManagement } from '../src/server-management/mock-server-management';
import { SERVER_MANAGEMENT } from '../src/server-management/server-management.tokens';
import {
  CERTIFICATE_EXPIRY_WARNING_DAYS,
  isCertificateExpiring,
} from '../src/certificates/certificate-expiry';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

describe('certificate metadata against PostgreSQL', () => {
  let app: INestApplication;
  let certificates: CertificatesService;
  let server: MockServerManagement;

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
    certificates = app.get(CertificatesService);
    server = app.get(SERVER_MANAGEMENT) as MockServerManagement;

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

  async function token(email = 'operator@example.com', password = 'Operator123!'): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(201);
    return response.body.accessToken as string;
  }

  it('creates, updates, searches, and flags expiring certificates from managed metadata', async () => {
    const auth = `Bearer ${await token()}`;
    const now = new Date('2026-06-01T00:00:00.000Z');
    const soon = new Date(now.getTime() + 15 * 86_400_000);
    const later = new Date(now.getTime() + 120 * 86_400_000);

    await certificates.upsertFromManaged({
      store: 'MY',
      subject: 'CN=Alpha User',
      issuer: 'CN=Corp CA',
      serial: 'SER-100',
      thumbprintSha1: 'ABCD1234',
      thumbprintSha256: 'deadbeef',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-01-01T00:00:00.000Z',
      notAfter: soon.toISOString(),
      keyUsage: ['digitalSignature'],
      hasPrivateKey: true,
    });

    await certificates.upsertFromManaged({
      store: 'ROOT',
      subject: 'CN=Root Anchor',
      issuer: 'CN=Root Anchor',
      serial: 'ROOT-1',
      thumbprintSha1: 'FFFF0000',
      thumbprintSha256: 'cafebabe',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.2',
      notBefore: '2024-01-01T00:00:00.000Z',
      notAfter: later.toISOString(),
      keyUsage: ['keyCertSign'],
      hasPrivateKey: false,
    });

    const updated = await certificates.upsertFromManaged({
      store: 'MY',
      subject: 'CN=Alpha User Updated',
      issuer: 'CN=Corp CA',
      serial: 'SER-100',
      thumbprintSha1: 'ABCD1234',
      thumbprintSha256: 'deadbeef',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-01-01T00:00:00.000Z',
      notAfter: soon.toISOString(),
      keyUsage: ['digitalSignature', 'nonRepudiation'],
      hasPrivateKey: true,
    });
    expect(updated.subject).toBe('CN=Alpha User Updated');
    expect(updated.keyUsage).toEqual(['digitalSignature', 'nonRepudiation']);

    expect(isCertificateExpiring(soon, now, CERTIFICATE_EXPIRY_WARNING_DAYS)).toBe(true);
    expect(isCertificateExpiring(later, now, CERTIFICATE_EXPIRY_WARNING_DAYS)).toBe(false);

    const bySubject = await request(app.getHttpServer())
      .get('/api/certificates')
      .query({ q: 'Alpha User', limit: 10 })
      .set('Authorization', auth)
      .expect(200);
    expect(bySubject.body.items).toHaveLength(1);
    expect(bySubject.body.items[0].serial).toBe('SER-100');

    const bySerial = await request(app.getHttpServer())
      .get('/api/certificates')
      .query({ q: 'ROOT-1' })
      .set('Authorization', auth)
      .expect(200);
    expect(bySerial.body.items).toHaveLength(1);
    expect(bySerial.body.items[0].store).toBe('ROOT');

    const byThumbprint = await request(app.getHttpServer())
      .get('/api/certificates')
      .query({ q: 'abcd12' })
      .set('Authorization', auth)
      .expect(200);
    expect(byThumbprint.body.items).toHaveLength(1);
    expect(byThumbprint.body.items[0].thumbprintSha1).toBe('abcd1234');

    const rootOnly = await request(app.getHttpServer())
      .get('/api/certificates')
      .query({ store: 'ROOT', limit: 20 })
      .set('Authorization', auth)
      .expect(200);
    expect(rootOnly.body.items.every((item: { store: string }) => item.store === 'ROOT')).toBe(
      true,
    );
    expect(rootOnly.body.items.some((item: { serial: string }) => item.serial === 'ROOT-1')).toBe(
      true,
    );
  });

  it('returns derived certificate status and revokedAt in list and details', async () => {
    const auth = `Bearer ${await token()}`;
    const now = Date.now();
    const expiringAt = new Date(now + 10 * 86_400_000).toISOString();
    const validUntil = new Date(now + 90 * 86_400_000).toISOString();
    const expiredAt = new Date(now - 2 * 86_400_000).toISOString();

    await certificates.upsertFromManaged({
      store: 'MY',
      subject: 'CN=Expiring Soon',
      issuer: 'CN=Corp CA',
      serial: 'EXP-1',
      thumbprintSha1: '1111aaaa',
      thumbprintSha256: '2222bbbb',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-01-01T00:00:00.000Z',
      notAfter: expiringAt,
      keyUsage: ['digitalSignature'],
      hasPrivateKey: true,
    });

    await certificates.upsertFromManaged({
      store: 'MY',
      subject: 'CN=Still Valid',
      issuer: 'CN=Corp CA',
      serial: 'VAL-1',
      thumbprintSha1: '3333cccc',
      thumbprintSha256: '4444dddd',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-01-01T00:00:00.000Z',
      notAfter: validUntil,
      keyUsage: ['digitalSignature'],
      hasPrivateKey: true,
    });

    await certificates.upsertFromManaged({
      store: 'ROOT',
      subject: 'CN=Past Due',
      issuer: 'CN=Past Due',
      serial: 'OLD-1',
      thumbprintSha1: '5555eeee',
      thumbprintSha256: '6666ffff',
      signatureAlgorithmOid: '1.2.643.7.1.1.1.2',
      notBefore: '2024-01-01T00:00:00.000Z',
      notAfter: expiredAt,
      keyUsage: ['keyCertSign'],
      hasPrivateKey: false,
    });

    const list = await request(app.getHttpServer())
      .get('/api/certificates')
      .query({ q: 'EXP-1', limit: 10 })
      .set('Authorization', auth)
      .expect(200);
    expect(list.body.items[0]).toMatchObject({ status: 'expiring', revokedAt: null });

    const detail = await request(app.getHttpServer())
      .get('/api/certificates/MY/3333cccc')
      .set('Authorization', auth)
      .expect(200);
    expect(detail.body).toMatchObject({ status: 'valid', revokedAt: null });

    const expired = await request(app.getHttpServer())
      .get('/api/certificates/ROOT/5555eeee')
      .set('Authorization', auth)
      .expect(200);
    expect(expired.body).toMatchObject({ status: 'expired', revokedAt: null });
  });

  it('clears revoked_at when a revoked certificate is imported again', async () => {
    server.reset();
    const auth = `Bearer ${await token()}`;
    const derBase64 = Buffer.from('reimport-after-revoke').toString('base64');
    const users = app.get<typeof User>(getModelToken(User));
    const operator = await users.findOne({ where: { email: 'operator@example.com' } });
    if (!operator) {
      throw new Error('operator user missing');
    }

    const imported = await request(app.getHttpServer())
      .post('/api/certificates/import')
      .set('Authorization', auth)
      .send({ store: 'MY', derBase64 })
      .expect(201);
    const thumb = imported.body.thumbprintSha1 as string;

    await certificates.revokeCertificate(
      { actorUserId: operator.id, actorEmail: operator.email },
      'MY',
      thumb,
    );

    const revoked = await request(app.getHttpServer())
      .get(`/api/certificates/MY/${thumb}`)
      .set('Authorization', auth)
      .expect(200);
    expect(revoked.body).toMatchObject({ status: 'revoked' });
    expect(revoked.body.revokedAt).toBeTruthy();

    await request(app.getHttpServer())
      .post('/api/certificates/import')
      .set('Authorization', auth)
      .send({ store: 'MY', derBase64 })
      .expect(201);

    const restored = await request(app.getHttpServer())
      .get(`/api/certificates/MY/${thumb}`)
      .set('Authorization', auth)
      .expect(200);
    expect(restored.body.revokedAt).toBeNull();
    expect(restored.body.status).not.toBe('revoked');
  });

  it('lets an operator import into ROOT and MY, export, and read journal entries', async () => {
    server.reset();
    const auth = `Bearer ${await token()}`;

    const root = await request(app.getHttpServer())
      .post('/api/certificates/import')
      .set('Authorization', auth)
      .send({ store: 'ROOT', derBase64: Buffer.from('root-cert-bytes').toString('base64') })
      .expect(201);
    expect(root.body.store).toBe('ROOT');

    const my = await request(app.getHttpServer())
      .post('/api/certificates/import')
      .set('Authorization', auth)
      .send({
        store: 'MY',
        derBase64: Buffer.from('user-cert-bytes').toString('base64'),
        password: 'pfx-password-not-logged',
      })
      .expect(201);
    expect(my.body.store).toBe('MY');
    expect(my.body.hasPrivateKey).toBe(true);

    const exported = await request(app.getHttpServer())
      .get(`/api/certificates/MY/${my.body.thumbprintSha1}/export`)
      .set('Authorization', auth)
      .expect(200);
    expect(exported.body.derBase64).toBeTruthy();
    expect(exported.body.privateKey).toBeUndefined();

    const journal = await request(app.getHttpServer())
      .get('/api/audit-events')
      .query({ action: 'certificate.import', limit: 20 })
      .set('Authorization', auth)
      .expect(200);
    expect(journal.body.items.length).toBeGreaterThanOrEqual(2);
    expect(
      journal.body.items.every((row: { action: string }) => row.action === 'certificate.import'),
    ).toBe(true);
  });

  it('returns 403 when an operator deletes or revokes a certificate', async () => {
    server.reset();
    const auth = `Bearer ${await token()}`;
    const imported = await request(app.getHttpServer())
      .post('/api/certificates/import')
      .set('Authorization', auth)
      .send({ store: 'MY', derBase64: Buffer.from('deny-delete').toString('base64') })
      .expect(201);
    const thumb = imported.body.thumbprintSha1 as string;

    const deleteSpy = jest.spyOn(server, 'deleteCertificate');

    await request(app.getHttpServer())
      .delete(`/api/certificates/MY/${thumb}`)
      .set('Authorization', auth)
      .expect(403);
    await request(app.getHttpServer())
      .post(`/api/certificates/MY/${thumb}/revoke`)
      .set('Authorization', auth)
      .expect(403);

    expect(deleteSpy).not.toHaveBeenCalled();
    deleteSpy.mockRestore();
  });
});
