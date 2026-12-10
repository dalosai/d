import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { CertificatesService } from '../src/certificates/certificates.service';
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

  async function token(): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'operator@example.com', password: 'Operator123!' })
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
  });
});
