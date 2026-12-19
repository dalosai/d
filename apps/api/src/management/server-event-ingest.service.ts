import { Inject, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import {
  SERVER_EVENT_OBJECT_TYPE,
  serverEventAction,
  type IngestServerEventsResponse,
  type ServerEvent,
} from '@cryptoarm/contracts';
import { Sequelize } from 'sequelize-typescript';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';
import { assertServerEventJournalMetadataWithinLimit } from './server-event-ingest.validation';

@Injectable()
export class ServerEventIngestService {
  constructor(
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

  async ingest(events: ServerEvent[]): Promise<IngestServerEventsResponse> {
    for (const event of events) {
      assertServerEventJournalMetadataWithinLimit(mapServerEvent(event).metadata);
    }

    return this.sequelize.transaction(async (transaction) => {
      let accepted = 0;
      for (const event of events) {
        const created = await this.audit.recordIfAbsent(mapServerEvent(event), { transaction });
        if (created) {
          accepted += 1;
        }
      }
      return { accepted };
    });
  }
}

export function mapServerEvent(event: ServerEvent) {
  return {
    action: serverEventAction(event.kind),
    actorUserId: null,
    actorEmail: null,
    objectType: SERVER_EVENT_OBJECT_TYPE,
    objectId: event.id,
    metadata: {
      ...(event.metadata ?? {}),
      source: 'server',
      kind: event.kind,
      message: event.message,
      serverOccurredAt: event.occurredAt,
    },
  };
}
