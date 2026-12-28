import type { AuditListItem } from '../api/audit-types';

export function metaString(metadata: Record<string, unknown>, key: string): string | null {
  const value = metadata[key];
  return typeof value === 'string' && value.length > 0 ? value : null;
}

export function metaNumber(metadata: Record<string, unknown>, key: string): number | null {
  const value = metadata[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function isServerSourced(item: AuditListItem): boolean {
  return metaString(item.metadata, 'source') === 'server';
}

export function eventClientIp(item: AuditListItem): string | null {
  return item.ip ?? metaString(item.metadata, 'ip');
}

export function eventUserAgent(item: AuditListItem): string | null {
  return item.userAgent ?? metaString(item.metadata, 'userAgent');
}

export function httpStatusBadgeClass(status: number): string {
  if (status >= 200 && status < 400) {
    return 'badge cert-status-valid';
  }
  if (status >= 400) {
    return 'badge cert-status-danger';
  }
  return 'badge';
}

export const JOURNAL_DETAIL_RESERVED_KEYS = new Set([
  'source',
  'kind',
  'message',
  'serverOccurredAt',
  'request',
  'response',
  'error',
  'method',
  'path',
  'statusCode',
  'durationMs',
  'requestId',
  'format',
  'ip',
  'userAgent',
]);

export function additionalMetadataKeys(metadata: Record<string, unknown>): string[] {
  return Object.keys(metadata)
    .filter((key) => !JOURNAL_DETAIL_RESERVED_KEYS.has(key))
    .sort((a, b) => a.localeCompare(b));
}

export function formatMetadataValue(value: unknown): string {
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'object') {
    return JSON.stringify(value, null, 2);
  }
  return String(value);
}
