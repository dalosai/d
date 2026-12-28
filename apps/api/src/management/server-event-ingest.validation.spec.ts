import { BadRequestException } from '@nestjs/common';
import { ingestServerEventsRequestSchema } from '@cryptoarm/contracts';
import { SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES } from './server-event-ingest.constants';
import { mapServerEvent } from './server-event-ingest.service';
import {
  assertServerEventJournalMetadataWithinLimit,
  serverEventJournalMetadataByteLength,
} from './server-event-ingest.validation';

describe('server event journal metadata validation', () => {
  it('measures UTF-8 byte length of JSON metadata', () => {
    expect(serverEventJournalMetadataByteLength({ note: 'привет' })).toBeGreaterThan(
      '{"note":"привет"}'.length,
    );
  });

  it('accepts metadata at the byte limit', () => {
    const pad = 'x'.repeat(SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES - 20);
    expect(() => assertServerEventJournalMetadataWithinLimit({ pad })).not.toThrow();
  });

  it('rejects metadata over the byte limit', () => {
    const pad = 'x'.repeat(SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES);
    expect(() => assertServerEventJournalMetadataWithinLimit({ pad })).toThrow(BadRequestException);
  });

  it('accepts nested metadata within depth limits', () => {
    const parsed = ingestServerEventsRequestSchema.parse({
      events: [
        {
          id: 'evt-nested',
          occurredAt: '2026-05-10T14:30:00+03:00',
          kind: 'sign',
          message: 'ok',
          metadata: {
            request: { options: { detach: true } },
            response: { nested: [1, 2, 3] },
          },
        },
      ],
    });
    expect(() =>
      assertServerEventJournalMetadataWithinLimit(mapServerEvent(parsed.events[0]!).metadata),
    ).not.toThrow();
  });

  it('rejects metadata nested deeper than the contract allows', () => {
    expect(() =>
      ingestServerEventsRequestSchema.parse({
        events: [
          {
            id: 'evt-too-deep',
            occurredAt: '2026-05-10T14:30:00+03:00',
            kind: 'error',
            message: 'fail',
            metadata: {
              l1: { l2: { l3: { l4: { l5: { l6: { deep: 'value' } } } } } },
            },
          },
        ],
      }),
    ).toThrow();
  });
});
