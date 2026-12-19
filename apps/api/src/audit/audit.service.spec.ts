import type { AuditEvent } from '../database/models/audit-event.model';
import { computeAuditHash, computeAuditHashLegacyCanonical } from './audit-hash';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  const rows: Array<Record<string, unknown>> = [];

  const events = {
    findAll: jest.fn(
      async ({ order, where, limit, offset, attributes }: Record<string, unknown>) => {
        const list = [...rows] as Array<{
          id: string;
          occurredAt: Date;
          actorUserId: string | null;
          actorEmail: string | null;
          action: string;
          objectType: string | null;
          objectId: string | null;
          metadata: Record<string, unknown>;
          prevHash: string | null;
          hash: string | null;
        }>;
        const orderSpec = order as [string, string][];
        if (orderSpec?.[0]?.[0] === 'occurredAt' && orderSpec[0][1] === 'DESC') {
          list.sort((a, b) => {
            const t = b.occurredAt.getTime() - a.occurredAt.getTime();
            return t !== 0 ? t : b.id.localeCompare(a.id);
          });
        } else {
          list.sort((a, b) => {
            const t = a.occurredAt.getTime() - b.occurredAt.getTime();
            return t !== 0 ? t : a.id.localeCompare(b.id);
          });
        }
        if (where && typeof where === 'object' && limit) {
          const max = limit as number;
          const start = typeof offset === 'number' ? offset : 0;
          const slice = list.slice(start, start + max);
          if (Array.isArray(attributes) && attributes.length === 1 && attributes[0] === 'id') {
            return slice.map((row) => ({ id: row.id }));
          }
          return slice;
        }
        return list;
      },
    ),
  };

  const auditRecorder = { record: jest.fn().mockResolvedValue(undefined) };
  const exportLimit = 2;
  const service = new AuditService(
    events as unknown as typeof AuditEvent,
    auditRecorder as never,
    exportLimit,
  );

  beforeEach(() => {
    rows.length = 0;
    events.findAll.mockClear();
  });

  it('verifies an intact hash chain and detects tampering', async () => {
    const occurredAt = new Date('2026-01-01T12:00:00.000Z');
    const payload = {
      occurredAt: occurredAt.toISOString(),
      actorUserId: 'user-1',
      actorEmail: 'u@example.com',
      action: 'auth.login',
      objectType: 'user',
      objectId: 'user-1',
      metadata: {},
      ip: '198.51.100.1',
      userAgent: 'UnitTest/1.0',
    };
    const hash = computeAuditHash(null, payload);
    rows.push({
      id: '00000000-0000-4000-8000-000000000010',
      occurredAt,
      actorUserId: payload.actorUserId,
      actorEmail: payload.actorEmail,
      action: payload.action,
      objectType: payload.objectType,
      objectId: payload.objectId,
      metadata: payload.metadata,
      ip: payload.ip,
      userAgent: payload.userAgent,
      prevHash: null,
      hash,
    });

    await expect(service.verifyHashChain()).resolves.toEqual({ ok: true });

    rows[0]!.hash = 'tampered';
    await expect(service.verifyHashChain()).resolves.toMatchObject({
      ok: false,
      reason: 'hash mismatch',
    });
  });

  it('fails verifyHashChain when a legacy hash row has non-null ip or user agent', async () => {
    const occurredAt = new Date('2026-01-03T12:00:00.000Z');
    const body = {
      occurredAt: occurredAt.toISOString(),
      actorUserId: null,
      actorEmail: 'legacy@example.com',
      action: 'test.legacy.ip',
      objectType: null,
      objectId: null,
      metadata: {},
    };
    const hash = computeAuditHashLegacyCanonical(null, body);
    rows.push({
      id: '00000000-0000-4000-8000-000000000012',
      occurredAt,
      actorUserId: body.actorUserId,
      actorEmail: body.actorEmail,
      action: body.action,
      objectType: body.objectType,
      objectId: body.objectId,
      metadata: body.metadata,
      ip: '198.51.100.50',
      userAgent: null,
      prevHash: null,
      hash,
    });
    await expect(service.verifyHashChain()).resolves.toMatchObject({
      ok: false,
      reason: 'hash mismatch',
    });
  });

  it('detects tampered ip on a row signed with the current hash format', async () => {
    const occurredAt = new Date('2026-01-02T12:00:00.000Z');
    const payload = {
      occurredAt: occurredAt.toISOString(),
      actorUserId: 'user-1',
      actorEmail: 'u@example.com',
      action: 'auth.logout',
      objectType: 'user',
      objectId: 'user-1',
      metadata: {},
      ip: '203.0.113.5',
      userAgent: 'Agent/2',
    };
    const hash = computeAuditHash(null, payload);
    rows.push({
      id: '00000000-0000-4000-8000-000000000011',
      occurredAt,
      actorUserId: payload.actorUserId,
      actorEmail: payload.actorEmail,
      action: payload.action,
      objectType: payload.objectType,
      objectId: payload.objectId,
      metadata: payload.metadata,
      ip: payload.ip,
      userAgent: payload.userAgent,
      prevHash: null,
      hash,
    });
    rows[0]!.ip = '203.0.113.6';
    await expect(service.verifyHashChain()).resolves.toMatchObject({
      ok: false,
      reason: 'hash mismatch',
    });
  });

  it('marks export as truncated when more rows exist than the configured limit', async () => {
    const base = {
      actorUserId: null,
      actorEmail: null,
      action: 'test.export',
      objectType: null,
      objectId: null,
      metadata: {},
      prevHash: null,
      hash: null,
    };
    for (let i = 0; i < 3; i += 1) {
      rows.push({
        ...base,
        id: `00000000-0000-4000-8000-00000000000${i}`,
        occurredAt: new Date(`2026-01-01T12:00:0${i}.000Z`),
      });
    }

    await expect(service.planCsvExport({})).resolves.toEqual({
      filters: expect.objectContaining({ action: null }),
      truncated: true,
      limit: exportLimit,
    });

    const chunks: string[] = [];
    for await (const chunk of service.streamExportCsv((await service.planCsvExport({})).filters, {
      actorUserId: 'admin',
      actorEmail: 'admin@example.com',
    })) {
      chunks.push(chunk);
    }
    const body = chunks.join('');
    const dataLines = body.trimEnd().split('\r\n').length - 1;
    expect(dataLines).toBe(exportLimit);
  });
});
