import type { AuditEvent } from '../database/models/audit-event.model';
import { computeAuditHash } from './audit-hash';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  const rows: Array<Record<string, unknown>> = [];

  const events = {
    findAll: jest.fn(async ({ order, where, limit }: Record<string, unknown>) => {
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
        return list.slice(0, max);
      }
      return list;
    }),
  };

  const auditRecorder = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new AuditService(events as unknown as typeof AuditEvent, auditRecorder as never);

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
});
