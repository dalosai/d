import { BadRequestException } from '@nestjs/common';
import { SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES } from './server-event-ingest.constants';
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
});
