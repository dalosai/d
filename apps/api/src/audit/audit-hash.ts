import { createHash } from 'node:crypto';

export interface AuditHashPayload {
  occurredAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  metadata: Record<string, unknown>;
}

export function computeAuditHash(prevHash: string | null, payload: AuditHashPayload): string {
  const canonical = JSON.stringify({
    prevHash,
    occurredAt: payload.occurredAt,
    actorUserId: payload.actorUserId,
    actorEmail: payload.actorEmail,
    action: payload.action,
    objectType: payload.objectType,
    objectId: payload.objectId,
    metadata: payload.metadata,
  });
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}
