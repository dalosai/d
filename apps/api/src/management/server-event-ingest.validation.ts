import { BadRequestException } from '@nestjs/common';
import { SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES } from './server-event-ingest.constants';

export function serverEventJournalMetadataByteLength(
  metadata: Readonly<Record<string, unknown>>,
): number {
  return Buffer.byteLength(JSON.stringify(metadata), 'utf8');
}

export function assertServerEventJournalMetadataWithinLimit(
  metadata: Readonly<Record<string, unknown>>,
): void {
  if (serverEventJournalMetadataByteLength(metadata) > SERVER_EVENT_JOURNAL_METADATA_MAX_BYTES) {
    throw new BadRequestException();
  }
}
