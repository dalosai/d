import { Inject, Injectable } from '@nestjs/common';
import {
  SERVER_EVENT_OBJECT_TYPE,
  serverEventAction,
  type IngestServerEventsResponse,
  type ServerEvent,
} from '@cryptoarm/contracts';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';

@Injectable()
export class ServerEventIngestService {
  constructor(@Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder) {}

  async ingest(events: ServerEvent[]): Promise<IngestServerEventsResponse> {
    let accepted = 0;
    for (const event of events) {
      const created = await this.audit.recordIfAbsent(mapServerEvent(event));
      if (created) {
        accepted += 1;
      }
    }
    return { accepted };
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
      source: 'server',
      kind: event.kind,
      message: event.message,
      serverOccurredAt: event.occurredAt,
      ...(event.metadata ?? {}),
    },
  };
}
