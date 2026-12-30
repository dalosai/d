import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import * as argon2 from 'argon2';
import request from 'supertest';
import { dashboardStatsSchema } from '@cryptoarm/contracts';
import { CertificatesService } from '../src/certificates/certificates.service';
import { MockServerManagement } from '../src/server-management/mock-server-management';
import { SERVER_MANAGEMENT } from '../src/server-management/server-management.tokens';
import { AuditEvent } from '../src/database/models/audit-event.model';
import { User } from '../src/database/models/user.model';
import { bootIntegrationApp } from './helpers/integration-app';

describe('GET /api/stats', () => {
  let app: INestApplication;
  let certificates: CertificatesService;
  let server: MockServerManagement;

  beforeAll(async () => {
    app = await bootIntegrationApp();
    certificates = app.get(CertificatesService);
    server = app.get(SERVER_MANAGEMENT) as MockServerManagement;

    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });

    const now = new Date();
    const soon = new Date(now.getTime() + 10 * 86_400_000);
    const past = new Date(now.getTime() - 5 * 86_400_000);

    await certificates.upsertFromManaged({
      store: 'MY',
      subject: 'CN=Expiring',
      issuer: 'CN=CA',
      serial: '1',
      thumbprintSha1: '1111111111111111111111111111111111111111',
      thumbprintSha256: 'a'.repeat(64),
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-01-01T00:00:00.000Z',
      notAfter: soon.toISOString(),
      keyUsage: [],
      hasPrivateKey: false,
    });

    await certificates.upsertFromManaged({
      store: 'ROOT',
      subject: 'CN=Expired',
      issuer: 'CN=ROOT',
      serial: '2',
      thumbprintSha1: '2222222222222222222222222222222222222222',
      thumbprintSha256: 'b'.repeat(64),
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2024-01-01T00:00:00.000Z',
      notAfter: past.toISOString(),
      keyUsage: [],
      hasPrivateKey: false,
    });

    const events = app.get<typeof AuditEvent>(getModelToken(AuditEvent));
    await events.bulkCreate([
      {
        occurredAt: new Date(now.getTime() - 2 * 3_600_000),
        action: 'auth.login',
        objectType: 'user',
        objectId: null,
        metadata: {},
        hash: 'hash-a',
        prevHash: null,
      },
      {
        occurredAt: new Date(now.getTime() - 3 * 86_400_000),
        action: 'settings.update',
        objectType: 'setting',
        objectId: 'PORT',
        metadata: {},
        hash: 'hash-b',
        prevHash: 'hash-a',
      },
    ]);

    server.setAppliedRevision(7);
  });

  afterAll(async () => {
    await app.close();
  });

  async function token(email = 'admin@example.com', password = 'ChangeMe123!'): Promise<string> {
    const response = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password })
      .expect(201);
    return response.body.accessToken as string;
  }

  it('returns aggregated metrics for admin', async () => {
    const auth = `Bearer ${await token()}`;
    const response = await request(app.getHttpServer())
      .get('/api/stats')
      .set('Authorization', auth)
      .expect(200);

    const parsed = dashboardStatsSchema.parse(response.body);
    expect(parsed.certificates?.total).toBeGreaterThanOrEqual(2);
    expect(parsed.certificates?.expiringWithin30Days).toBeGreaterThanOrEqual(1);
    expect(parsed.certificates?.expired).toBeGreaterThanOrEqual(1);
    expect(parsed.journal?.last24Hours).toBeGreaterThanOrEqual(1);
    expect(parsed.journal?.last7Days).toBeGreaterThanOrEqual(1);
    expect(parsed.settings?.revision).toBeDefined();
    expect(parsed.users?.total).toBeGreaterThanOrEqual(2);
    expect(parsed.recentEvents?.length).toBeGreaterThan(0);
    expect(parsed.server).toBeDefined();
    if (parsed.server!.configured) {
      expect(['reachable', 'unreachable']).toContain(parsed.server!.linkState);
    } else {
      expect(parsed.server!.linkState).toBe('unconfigured');
    }
  });

  it('omits users for operator', async () => {
    const auth = `Bearer ${await token('operator@example.com', 'Operator123!')}`;
    const response = await request(app.getHttpServer())
      .get('/api/stats')
      .set('Authorization', auth)
      .expect(200);

    const parsed = dashboardStatsSchema.parse(response.body);
    expect(parsed.certificates).toBeDefined();
    expect(parsed.users).toBeUndefined();
  });

  it('rejects unauthenticated requests', async () => {
    await request(app.getHttpServer()).get('/api/stats').expect(401);
  });
});
