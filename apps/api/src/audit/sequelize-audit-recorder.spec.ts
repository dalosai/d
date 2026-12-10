import type { Transaction } from 'sequelize';
import type { Sequelize } from 'sequelize-typescript';
import type { AuditEvent } from '../database/models/audit-event.model';
import { SequelizeAuditRecorder } from './sequelize-audit-recorder';

describe('SequelizeAuditRecorder', () => {
  it('recordIfAbsent skips a second append for the same object key', async () => {
    const rows: Array<Record<string, unknown>> = [];
    const events = {
      findOne: jest.fn(async ({ where, order, transaction: _tx }: Record<string, unknown>) => {
        if (where && typeof where === 'object') {
          const match = rows.find(
            (row) =>
              row.objectType === (where as { objectType: string }).objectType &&
              row.objectId === (where as { objectId: string }).objectId,
          );
          return match ?? null;
        }
        if (Array.isArray(order)) {
          if (rows.length === 0) {
            return null;
          }
          const sorted = [...rows].sort((a, b) => {
            const aDate = (a.occurredAt as Date).getTime();
            const bDate = (b.occurredAt as Date).getTime();
            return bDate - aDate;
          });
          return sorted[0];
        }
        return null;
      }),
      create: jest.fn(async (values: Record<string, unknown>) => {
        rows.push({ ...values, id: `row-${rows.length + 1}` });
      }),
    };

    const sequelize = {
      query: jest.fn(async () => undefined),
      transaction: jest.fn(async (fn: (tx: Transaction) => Promise<unknown>) =>
        fn({} as Transaction),
      ),
    };

    const recorder = new SequelizeAuditRecorder(
      events as unknown as typeof AuditEvent,
      sequelize as unknown as Sequelize,
    );

    const input = {
      action: 'server.sign',
      actorUserId: null,
      actorEmail: null,
      objectType: 'server.event',
      objectId: 'evt-dup',
      occurredAt: new Date('2026-01-02T00:00:00.000Z'),
      metadata: { source: 'server' },
    };

    await expect(recorder.recordIfAbsent(input)).resolves.toBe(true);
    await expect(recorder.recordIfAbsent(input)).resolves.toBe(false);
    expect(rows).toHaveLength(1);
    expect(events.create).toHaveBeenCalledTimes(1);
  });
});
