import { createHash } from 'node:crypto';

export interface AuditHashPayload {
  occurredAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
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

export type AuditHashBodyPayload = Omit<AuditHashPayload, 'ip' | 'userAgent'>;

function digest(canonical: string): string {
  return createHash('sha256').update(canonical, 'utf8').digest('hex');
}

/** Current hash format: canonical JSON including ip and userAgent. */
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
    ip: payload.ip,
    userAgent: payload.userAgent,
  });
  return digest(canonical);
}

/** Rows before ip/userAgent were part of the chain (canonical metadata). */
export function computeAuditHashLegacyCanonical(
  prevHash: string | null,
  payload: AuditHashBodyPayload,
): string {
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
  return digest(canonical);
}

/** Earliest journal rows used plain JSON.stringify for metadata key order. */
export function computeAuditHashLegacyRaw(
  prevHash: string | null,
  payload: AuditHashBodyPayload,
): string {
  const raw = JSON.stringify({
    prevHash,
    occurredAt: payload.occurredAt,
    actorUserId: payload.actorUserId,
    actorEmail: payload.actorEmail,
    action: payload.action,
    objectType: payload.objectType,
    objectId: payload.objectId,
    metadata: payload.metadata,
  });
  return digest(raw);
}

export function hashPayloadFromRow(row: {
  occurredAt: Date;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  metadata: Record<string, unknown>;
  ip: string | null;
  userAgent: string | null;
}): AuditHashPayload {
  return {
    occurredAt: row.occurredAt.toISOString(),
    actorUserId: row.actorUserId,
    actorEmail: row.actorEmail,
    action: row.action,
    objectType: row.objectType,
    objectId: row.objectId,
    metadata: { ...row.metadata },
    ip: row.ip,
    userAgent: row.userAgent,
  };
}

export function hashBodyFromPayload(payload: AuditHashPayload): AuditHashBodyPayload {
  return {
    occurredAt: payload.occurredAt,
    actorUserId: payload.actorUserId,
    actorEmail: payload.actorEmail,
    action: payload.action,
    objectType: payload.objectType,
    objectId: payload.objectId,
    metadata: payload.metadata,
  };
}

export function storedHashMatchesRow(
  storedHash: string,
  prevHash: string | null,
  payload: AuditHashPayload,
): boolean {
  if (storedHash === computeAuditHash(prevHash, payload)) {
    return true;
  }
  if (payload.ip !== null || payload.userAgent !== null) {
    return false;
  }
  const body = hashBodyFromPayload(payload);
  return (
    storedHash === computeAuditHashLegacyCanonical(prevHash, body) ||
    storedHash === computeAuditHashLegacyRaw(prevHash, body)
  );
}
