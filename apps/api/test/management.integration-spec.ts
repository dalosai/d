import { getConnectionToken } from '@nestjs/sequelize';
import type { INestApplication } from '@nestjs/common';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import * as argon2 from 'argon2';
import type { Sequelize } from 'sequelize-typescript';
import request, { type Response } from 'supertest';
import { AppModule } from '../src/app.module';
import { AuditService } from '../src/audit/audit.service';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import pg from 'pg';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';
import { AuditEvent } from '../src/database/models/audit-event.model';
import { SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES } from '../src/management/server-event-ingest.constants';

const managementToken = process.env.MANAGEMENT_TOKEN ?? 'integration-mgmt-token-ok';

function managementAuth(): { Authorization: string } {
  return { Authorization: `Bearer ${managementToken}` };
}

function startManagementLongPoll(
  httpClient: () => request.SuperTest<request.Test>,
  sinceRevision: number,
): {
  promise: Promise<Response>;
  started: Promise<void>;
} {
  let startedResolve!: () => void;
  const started = new Promise<void>((resolve) => {
    startedResolve = resolve;
  });
  const promise = new Promise<Response>((resolve, reject) => {
    httpClient()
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

describe('management config against PostgreSQL', () => {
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

  it('requires the management token and long-polls after a settings write', async () => {
    await http().get('/api/management/config').expect(401);
    await http()
      .get('/api/management/config')
      .set('Authorization', 'Bearer wrong-management-token')
      .expect(401);
    await http()
      .get('/api/management/config?since=not-a-revision')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(400);
    await http()
      .get('/api/management/config?since=-1')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(400);

    const initial = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    expect(initial.body.revision).toBe(0);
    expect(initial.body.restartRequired).toContain('PORT');
    expect(initial.body.entrypointRequired).toContain('TRUSTED_LICENSE');
    expect(initial.body.values).toEqual({});

    const poll = http()
      .get('/api/management/config?since=0')
      .set('Authorization', `Bearer ${managementToken}`);

    const admin = await adminToken();
    const saved = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'PORT', value: '3041' })
      .expect(200);
    expect(saved.body.revision).toBe(1);

    const pulled = await poll.expect(200);
    expect(pulled.body.revision).toBe(1);
    expect(pulled.body.values.PORT).toBe('3041');

    const secretWrite = await http()
      .patch('/api/settings')
      .set('Authorization', `Bearer ${admin}`)
      .send({ key: 'TRUSTED_LICENSE', value: 'server-license' })
      .expect(200);
    expect(secretWrite.body.revision).toBe(2);

    const secretPull = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    expect(secretPull.body.values.TRUSTED_LICENSE).toBe('server-license');
    expect(JSON.stringify(secretPull.body.items)).toBeUndefined();
  });

  it('wakes a waiting long-poll when another connection NOTIFYs settings_changed', async () => {
    const baseline = await http()
      .get('/api/management/config')
      .set('Authorization', `Bearer ${managementToken}`)
      .expect(200);
    const since = baseline.body.revision as number;

    const longPoll = startManagementLongPoll(http, since);
    await longPoll.started;
    const stillWaiting = await Promise.race([
      longPoll.promise.then(() => 'completed' as const),
      new Promise<'pending'>((resolve) => setTimeout(() => resolve('pending'), 250)),
    ]);
    expect(stillWaiting).toBe('pending');

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    const nextRevision = since + 1;
    const replica = new pg.Client({ connectionString: databaseUrl });
    await replica.connect();
    try {
      await replica.query('BEGIN');
      await replica.query(`UPDATE settings_meta SET revision = $1::bigint WHERE id = 1`, [
        String(nextRevision),
      ]);
      await replica.query(
        `INSERT INTO setting_values (key, value)
         VALUES ('PORT', '3099')
         ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      );
      await replica.query(`SELECT pg_notify($1, $2)`, [
        'settings_changed',
        JSON.stringify({ revision: nextRevision }),
      ]);
      await replica.query('COMMIT');
    } finally {
      await replica.end();
    }

    const pulled = await longPoll.promise;
    expect(pulled.status).toBe(200);
    expect(pulled.body.revision).toBe(nextRevision);
    expect(pulled.body.values.PORT).toBe('3099');
  });

  it('ingests server operational events with management auth, dedup, and immutability', async () => {
    await http().post('/api/management/events').send({ events: [] }).expect(401);
    await http()
      .post('/api/management/events')
      .set('Authorization', 'Bearer wrong-management-token')
      .send({ events: [] })
      .expect(401);

    const payload = {
      events: [
        {
          id: 'server-evt-verify-1',
          occurredAt: '2026-05-10T14:30:00+03:00',
          kind: 'verify',
          message: 'Signature valid',
        },
        {
          id: 'server-evt-config-1',
          occurredAt: '2026-05-10T14:31:00+03:00',
          kind: 'config.applied',
          message: 'Hot reload applied',
          metadata: { revision: 3 },
        },
      ],
    };

    const first = await http()
      .post('/api/management/events')
      .set('Authorization', `Bearer ${managementToken}`)
      .send(payload)
      .expect(201);
    expect(first.body).toEqual({ accepted: 2 });

    const duplicate = await http()
      .post('/api/management/events')
      .set('Authorization', `Bearer ${managementToken}`)
      .send(payload)
      .expect(201);
    expect(duplicate.body).toEqual({ accepted: 0 });

    const admin = await adminToken();
    const journal = await http()
      .get('/api/audit-events?action=server.verify&limit=20')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    const verifyRow = journal.body.items.find(
      (row: { objectId: string }) => row.objectId === 'server-evt-verify-1',
    );
    expect(verifyRow).toMatchObject({
      action: 'server.verify',
      objectType: 'server.event',
      metadata: {
        source: 'server',
        kind: 'verify',
        message: 'Signature valid',
        serverOccurredAt: '2026-05-10T14:30:00+03:00',
      },
    });

    const sequelize = app.get<Sequelize>(getConnectionToken());
    await expect(
      sequelize.query(
        `UPDATE audit_events SET action = 'tampered' WHERE object_id = 'server-evt-verify-1'`,
      ),
    ).rejects.toThrow();

    await expect(app.get(AuditService).verifyHashChain()).resolves.toEqual({ ok: true });
  });

  it('ingests structured metadata with client ip and user agent', async () => {
    const payload = {
      events: [
        {
          id: 'server-evt-rich-1',
          occurredAt: '2026-05-10T15:00:00+03:00',
          kind: 'sign',
          message: 'Signed with details',
          ip: '203.0.113.55',
          userAgent: 'ServerTestClient/1.0',
          metadata: {
            method: 'POST',
            path: '/api/v1/sign',
            statusCode: 200,
            request: { format: 'pades', flags: ['detach'] },
            response: { valid: true, signersCount: 1 },
          },
        },
      ],
    };

    const ingest = await http()
      .post('/api/management/events')
      .set('Authorization', `Bearer ${managementToken}`)
      .send(payload)
      .expect(201);
    expect(ingest.body).toEqual({ accepted: 1 });

    const admin = await adminToken();
    const journal = await http()
      .get('/api/audit-events?action=server.sign&limit=20')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    const row = journal.body.items.find(
      (item: { objectId: string }) => item.objectId === 'server-evt-rich-1',
    );
    expect(row).toMatchObject({
      ip: '203.0.113.55',
      userAgent: 'ServerTestClient/1.0',
      metadata: expect.objectContaining({
        method: 'POST',
        request: { format: 'pades', flags: ['detach'] },
        response: { valid: true, signersCount: 1 },
      }),
    });
  });

  it('rolls back the entire ingest batch when a journal append fails mid-batch', async () => {
    const events = app.get<typeof AuditEvent>(getModelToken(AuditEvent));
    const before = await events.count();
    const payload = {
      events: [
        {
          id: 'server-evt-batch-a',
          occurredAt: '2026-05-11T10:00:00+03:00',
          kind: 'sign',
          message: 'First',
        },
        {
          id: 'server-evt-batch-b',
          occurredAt: '2026-05-11T10:01:00+03:00',
          kind: 'verify',
          message: 'Second',
        },
        {
          id: 'server-evt-batch-c',
          occurredAt: '2026-05-11T10:02:00+03:00',
          kind: 'error',
          message: 'Third',
        },
      ],
    };

    const originalCreate = events.create.bind(events);
    let createCalls = 0;
    const createSpy = jest.spyOn(events, 'create').mockImplementation(async (values, options) => {
      createCalls += 1;
      if (createCalls === 2) {
        throw new Error('simulated mid-batch failure');
      }
      return originalCreate(values, options);
    });

    try {
      await http()
        .post('/api/management/events')
        .set('Authorization', `Bearer ${managementToken}`)
        .send(payload)
        .expect(500);

      expect(await events.count()).toBe(before);
      expect(await events.count({ where: { objectId: 'server-evt-batch-a' } })).toBe(0);
      expect(await events.count({ where: { objectId: 'server-evt-batch-b' } })).toBe(0);
      expect(await events.count({ where: { objectId: 'server-evt-batch-c' } })).toBe(0);
      await expect(app.get(AuditService).verifyHashChain()).resolves.toEqual({ ok: true });
    } finally {
      createSpy.mockRestore();
    }
  });

  it('rejects oversized journal metadata with 400 and accepts metadata within the limit', async () => {
    const events = app.get<typeof AuditEvent>(getModelToken(AuditEvent));
    const before = await events.count();

    const oversizedMetadata = {
      blob: 'x'.repeat(SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES),
    };
    await http()
      .post('/api/management/events')
      .set('Authorization', `Bearer ${managementToken}`)
      .send({
        events: [
          {
            id: 'server-evt-meta-too-big',
            occurredAt: '2026-05-12T10:00:00+03:00',
            kind: 'sign',
            message: 'Too much metadata',
            metadata: oversizedMetadata,
          },
        ],
      })
      .expect(400);
    expect(await events.count()).toBe(before);

    const withinLimit = {
      note: 'x'.repeat(Math.max(0, SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES - 256)),
    };
    const accepted = await http()
      .post('/api/management/events')
      .set('Authorization', `Bearer ${managementToken}`)
      .send({
        events: [
          {
            id: 'server-evt-meta-ok',
            occurredAt: '2026-05-12T10:01:00+03:00',
            kind: 'verify',
            message: 'Within limit',
            metadata: withinLimit,
          },
        ],
      })
      .expect(201);
    expect(accepted.body).toEqual({ accepted: 1 });
    expect(await events.count({ where: { objectId: 'server-evt-meta-ok' } })).toBe(1);
  });
});
