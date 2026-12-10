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

function canonicalize(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => canonicalize(item));
  }
  const record = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(record).sort()) {
    sorted[key] = canonicalize(record[key]);
  }
  return sorted;
}

/** JSON with recursively sorted object keys (stable across jsonb round-trips). */
export function canonicalJsonStringify(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

export function computeAuditHash(prevHash: string | null, payload: AuditHashPayload): string {
  const canonical = canonicalJsonStringify({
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
