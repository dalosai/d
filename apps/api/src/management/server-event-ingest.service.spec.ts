import type { ServerEvent } from '@cryptoarm/contracts';
import { mapServerEvent, ServerEventIngestService } from './server-event-ingest.service';

describe('ServerEventIngestService', () => {
  const sample: ServerEvent = {
    id: 'evt-001',
    occurredAt: '2026-06-01T10:00:00+03:00',
    kind: 'sign',
    message: 'Document signed',
    metadata: { thumbprint: 'abc' },
  };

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
    const service = new ServerEventIngestService(audit as never);
    const result = await service.ingest([
      sample,
      { ...sample, id: 'evt-002', kind: 'verify', message: 'ok' },
      { ...sample, id: 'evt-003', kind: 'error', message: 'fail' },
    ]);
    expect(result).toEqual({ accepted: 2 });
    expect(audit.recordIfAbsent).toHaveBeenCalledTimes(3);
  });
});
