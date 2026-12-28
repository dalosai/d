import type { ServerEvent } from '@cryptoarm/contracts';
import { SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES } from './server-event-ingest.constants';
import { mapServerEvent, ServerEventIngestService } from './server-event-ingest.service';

describe('ServerEventIngestService', () => {
  const sample: ServerEvent = {
    id: 'evt-001',
    occurredAt: '2026-06-01T10:00:00+03:00',
    kind: 'sign',
    message: 'Document signed',
    metadata: { thumbprint: 'abc' },
  };

  it('maps top-level ip and userAgent and falls back to metadata strings', () => {
    expect(
      mapServerEvent({
        ...sample,
        ip: '203.0.113.9',
        userAgent: 'Client/1.0',
      }),
    ).toMatchObject({
      ip: '203.0.113.9',
      userAgent: 'Client/1.0',
    });
    expect(
      mapServerEvent({
        ...sample,
        metadata: { thumbprint: 'abc', ip: '198.51.100.2', userAgent: 'Legacy/1' },
      }),
    ).toMatchObject({
      ip: '198.51.100.2',
      userAgent: 'Legacy/1',
    });
    expect(
      mapServerEvent({
        ...sample,
        ip: '203.0.113.9',
        metadata: { ip: '198.51.100.2' },
      }),
    ).toMatchObject({
      ip: '203.0.113.9',
    });
  });

  it('preserves structured metadata objects', () => {
    const mapped = mapServerEvent({
      ...sample,
      metadata: {
        method: 'POST',
        request: { format: 'pades', flags: ['detach'] },
        response: { valid: true },
      },
    });
    expect(mapped.metadata.request).toEqual({ format: 'pades', flags: ['detach'] });
    expect(mapped.metadata.response).toEqual({ valid: true });
  });

  it('does not let server metadata override fixed journal fields', () => {
    const overridden = mapServerEvent({
      ...sample,
      metadata: {
        source: 'spoof',
        kind: 'spoof',
        message: 'spoof',
        serverOccurredAt: '1999-01-01T00:00:00Z',
        thumbprint: 'abc',
      },
    });
    expect(overridden.metadata).toEqual({
      thumbprint: 'abc',
      source: 'server',
      kind: 'sign',
      message: 'Document signed',
      serverOccurredAt: '2026-06-01T10:00:00+03:00',
    });
  });

  it('maps server events to journal rows marked as server-sourced', () => {
    expect(mapServerEvent(sample)).toEqual({
      action: 'server.sign',
      actorUserId: null,
      actorEmail: null,
      objectType: 'server.event',
      objectId: 'evt-001',
      ip: null,
      userAgent: null,
      metadata: {
        source: 'server',
        kind: 'sign',
        message: 'Document signed',
        serverOccurredAt: '2026-06-01T10:00:00+03:00',
        thumbprint: 'abc',
      },
    });
  });

  it('counts only newly accepted events', async () => {
    const audit = {
      recordIfAbsent: jest
        .fn()
        .mockResolvedValueOnce(true)
        .mockResolvedValueOnce(false)
        .mockResolvedValueOnce(true),
    };
    const transaction = { id: 'tx-1' };
    const sequelize = {
      transaction: jest.fn(async (fn: (tx: typeof transaction) => Promise<unknown>) =>
        fn(transaction),
      ),
    };
    const service = new ServerEventIngestService(audit as never, sequelize as never);
    const result = await service.ingest([
      sample,
      { ...sample, id: 'evt-002', kind: 'verify', message: 'ok' },
      { ...sample, id: 'evt-003', kind: 'error', message: 'fail' },
    ]);
    expect(result).toEqual({ accepted: 2 });
    expect(audit.recordIfAbsent).toHaveBeenCalledTimes(3);
    for (const call of audit.recordIfAbsent.mock.calls) {
      expect(call[1]).toEqual({ transaction });
    }
  });

  it('rejects ingest before opening a transaction when journal metadata is too large', async () => {
    const audit = { recordIfAbsent: jest.fn() };
    const sequelize = { transaction: jest.fn() };
    const service = new ServerEventIngestService(audit as never, sequelize as never);
    const huge = {
      ...sample,
      metadata: { blob: 'x'.repeat(SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES) },
    };
    await expect(service.ingest([huge])).rejects.toThrow('Bad Request');
    expect(sequelize.transaction).not.toHaveBeenCalled();
    expect(audit.recordIfAbsent).not.toHaveBeenCalled();
  });

  it('aborts the transaction when a journal append fails mid-batch', async () => {
    const transaction = { id: 'tx-rollback' };
    const audit = {
      recordIfAbsent: jest
        .fn()
        .mockResolvedValueOnce(true)
        .mockRejectedValueOnce(new Error('append failed')),
    };
    const sequelize = {
      transaction: jest.fn(async (fn: (tx: typeof transaction) => Promise<unknown>) =>
        fn(transaction),
      ),
    };
    const service = new ServerEventIngestService(audit as never, sequelize as never);
    await expect(
      service.ingest([sample, { ...sample, id: 'evt-002', kind: 'verify', message: 'ok' }]),
    ).rejects.toThrow('append failed');
    expect(audit.recordIfAbsent).toHaveBeenCalledTimes(2);
  });
});
