import { getConnectionToken } from '@nestjs/sequelize';
import { type INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { Sequelize } from 'sequelize-typescript';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { JOURNAL_EXPORT_MAX_ROWS } from '../src/audit/audit-export-config';
import { AUDIT_RECORDER } from '../src/audit/audit-recorder';
import { computeAuditHashLegacyCanonical } from '../src/audit/audit-hash';
import { AuditService } from '../src/audit/audit.service';
import { AuditEvent } from '../src/database/models/audit-event.model';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

describe('immutable journal', () => {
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

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, app.get(AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function server() {
    return request(app.getHttpServer());
  }

  async function adminToken(): Promise<string> {
    const login = await server()
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);
    return login.body.accessToken as string;
  }

  it('records distinct login outcomes without passwords and verifies the hash chain', async () => {
    const before = await server()
      .get('/api/audit-events?action=auth.login.failed&limit=50')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    const failedBefore = before.body.items.length;

    await server()
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'definitely-wrong' })
      .expect(401);

    const failed = await server()
      .get('/api/audit-events?action=auth.login.failed&limit=50')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    expect(failed.body.items.length).toBeGreaterThan(failedBefore);
    const latestFailed = failed.body.items[0];
    expect(latestFailed.action).toBe('auth.login.failed');
    expect(JSON.stringify(latestFailed)).not.toContain('definitely-wrong');

    const logins = await server()
      .get('/api/audit-events?action=auth.login&limit=5')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    expect(logins.body.items.some((row: { action: string }) => row.action === 'auth.login')).toBe(
      true,
    );

    await expect(app.get(AuditService).verifyHashChain()).resolves.toEqual({ ok: true });
  });

  it('requires authentication and journal.read for the journal list', async () => {
    await server().get('/api/audit-events').expect(401);

    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    const operator = await server()
      .post('/api/auth/login')
      .send({ email: 'operator@example.com', password: 'Operator123!' })
      .expect(201);
    const journal = await server()
      .get('/api/audit-events?limit=5')
      .set('Authorization', `Bearer ${operator.body.accessToken}`)
      .expect(200);
    expect(journal.body.items.length).toBeGreaterThan(0);
    for (let i = 1; i < journal.body.items.length; i += 1) {
      const prev = journal.body.items[i - 1].occurredAt as string;
      const cur = journal.body.items[i].occurredAt as string;
      expect(prev >= cur).toBe(true);
    }
  });

  it('verifies legacy rows signed without ip in the hash payload', async () => {
    const events = app.get<typeof AuditEvent>(getModelToken(AuditEvent));
    const tail = await events.findOne({
      order: [
        ['occurredAt', 'DESC'],
        ['id', 'DESC'],
      ],
    });
    const prevHash = tail?.hash ?? null;
    const occurredAt = new Date('2031-06-01T00:00:00.000Z');
    const body = {
      occurredAt: occurredAt.toISOString(),
      actorUserId: null,
      actorEmail: 'legacy@example.com',
      action: 'test.legacy.hash',
      objectType: 'demo',
      objectId: 'legacy-1',
      metadata: { note: 'pre-ip' },
    };
    const hash = computeAuditHashLegacyCanonical(prevHash, body);
    await events.create({
      occurredAt,
      actorUserId: body.actorUserId,
      actorEmail: body.actorEmail,
      action: body.action,
      objectType: body.objectType,
      objectId: body.objectId,
      metadata: body.metadata,
      ip: null,
      userAgent: null,
      prevHash,
      hash,
    });
    await expect(app.get(AuditService).verifyHashChain()).resolves.toEqual({ ok: true });
  });

  it('verifies the hash chain after jsonb reorders metadata keys', async () => {
    const recorder = app.get(AUDIT_RECORDER);
    await recorder.record({
      action: 'test.metadata_order',
      actorUserId: null,
      actorEmail: null,
      metadata: {
        zebra: 1,
        alpha: 2,
        middle: 3,
        nested: { z: 1, a: 2, m: 3 },
      },
    });
    await expect(app.get(AuditService).verifyHashChain()).resolves.toEqual({ ok: true });
  });

  it('rejects an invalid journal cursor timestamp', async () => {
    const badCursor = Buffer.from(
      JSON.stringify({ t: 'not-a-date', id: '00000000-0000-4000-8000-000000000001' }),
      'utf8',
    ).toString('base64url');
    await server()
      .get(`/api/audit-events?cursor=${encodeURIComponent(badCursor)}`)
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(400);
  });

  it('rejects invalid export filters with JSON before CSV headers', async () => {
    const token = await adminToken();
    const bad = await server()
      .get('/api/audit-events/export?from=not-a-date')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
    expect(bad.headers['content-type']).toContain('application/json');
    expect(bad.headers['content-disposition']).toBeUndefined();
    expect(bad.headers['x-export-truncated']).toBeUndefined();
  });

  it('rejects from after to for list and export', async () => {
    const token = await adminToken();
    const range = 'from=2026-02-01T00:00:00.000Z&to=2026-01-01T00:00:00.000Z';
    await server()
      .get(`/api/audit-events?${range}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
    const exported = await server()
      .get(`/api/audit-events/export?${range}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
    expect(exported.headers['content-type']).toContain('application/json');
    expect(exported.headers['content-disposition']).toBeUndefined();
  });

  it('denies journal CSV export to operators and allows admins with filters', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    await users.create({
      email: 'export-operator@example.com',
      passwordHash: await argon2.hash('Operator123!', { type: argon2.argon2id }),
      role: 'OPERATOR',
    });
    const operator = await server()
      .post('/api/auth/login')
      .send({ email: 'export-operator@example.com', password: 'Operator123!' })
      .expect(201);

    await server()
      .get('/api/audit-events/export')
      .set('Authorization', `Bearer ${operator.body.accessToken}`)
      .expect(403);

    const recorder = app.get(AUDIT_RECORDER);
    await recorder.record({
      action: 'test.export.alpha',
      actorUserId: null,
      actorEmail: 'alpha@example.com',
      objectType: 'demo',
      objectId: 'demo-1',
      metadata: { tag: 'alpha' },
    });
    await recorder.record({
      action: 'test.export.beta',
      actorUserId: null,
      actorEmail: 'beta@example.com',
      objectType: 'demo',
      objectId: 'demo-2',
      metadata: { tag: 'beta' },
    });

    const token = await adminToken();
    const exported = await server()
      .get('/api/audit-events/export?action=test.export.alpha')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(exported.headers['content-type']).toContain('text/csv');
    expect(exported.headers['x-export-truncated']).toBe('false');
    expect(exported.headers['x-export-limit']).toBe('100000');
    expect(exported.text).toContain('test.export.alpha');
    expect(exported.text).not.toContain('test.export.beta');

    const exportRows = await server()
      .get('/api/audit-events?action=journal.export&limit=5')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(exportRows.body.items[0]?.action).toBe('journal.export');
    expect(exportRows.body.items[0]?.metadata?.rowCount).toBe(1);

    const filtered = await server()
      .get('/api/audit-events?actor=alpha@example.com&objectType=demo&limit=10')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(
      filtered.body.items.every(
        (row: { actorEmail: string | null; objectType: string | null }) =>
          row.actorEmail === 'alpha@example.com' && row.objectType === 'demo',
      ),
    ).toBe(true);
  });

  it('rejects truncate on audit_events and setting_changes', async () => {
    const sequelize = app.get<Sequelize>(getConnectionToken());
    await expect(sequelize.query('TRUNCATE audit_events')).rejects.toThrow(/truncated|truncate/i);
    await expect(sequelize.query('TRUNCATE setting_changes')).rejects.toThrow(
      /truncated|truncate/i,
    );
  });

  it('rejects a legacy hash when the row carries ip or user agent', async () => {
    const events = app.get<typeof AuditEvent>(getModelToken(AuditEvent));
    const tail = await events.findOne({
      order: [
        ['occurredAt', 'DESC'],
        ['id', 'DESC'],
      ],
    });
    const prevHash = tail?.hash ?? null;
    const occurredAt = new Date('2031-06-02T00:00:00.000Z');
    const body = {
      occurredAt: occurredAt.toISOString(),
      actorUserId: null,
      actorEmail: 'legacy-forged@example.com',
      action: 'test.legacy.forged_ip',
      objectType: 'demo',
      objectId: 'legacy-forged',
      metadata: {},
    };
    const hash = computeAuditHashLegacyCanonical(prevHash, body);
    await events.create({
      occurredAt,
      actorUserId: body.actorUserId,
      actorEmail: body.actorEmail,
      action: body.action,
      objectType: body.objectType,
      objectId: body.objectId,
      metadata: body.metadata,
      ip: '198.51.100.66',
      userAgent: 'ForgedAgent/9',
      prevHash,
      hash,
    });
    await expect(app.get(AuditService).verifyHashChain()).resolves.toMatchObject({
      ok: false,
      reason: 'hash mismatch',
    });
  });
});

describe('journal CSV export row limit', () => {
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

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(JOURNAL_EXPORT_MAX_ROWS)
      .useValue(2)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app, app.get(AppConfigService));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function adminToken(): Promise<string> {
    const login = await request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email: 'admin@example.com', password: 'ChangeMe123!' })
      .expect(201);
    return login.body.accessToken as string;
  }

  it('sets X-Export-Truncated when more rows match than the export limit', async () => {
    const recorder = app.get(AUDIT_RECORDER);
    for (let i = 0; i < 3; i += 1) {
      await recorder.record({
        action: 'test.export.truncate',
        actorUserId: null,
        actorEmail: `truncate-${i}@example.com`,
        metadata: { index: i },
      });
    }

    const exported = await request(app.getHttpServer())
      .get('/api/audit-events/export?action=test.export.truncate')
      .set('Authorization', `Bearer ${await adminToken()}`)
      .expect(200);
    expect(exported.headers['x-export-truncated']).toBe('true');
    expect(exported.headers['x-export-limit']).toBe('2');
    const dataLines = exported.text.trimEnd().split('\r\n').length - 1;
    expect(dataLines).toBe(2);
  });
});
