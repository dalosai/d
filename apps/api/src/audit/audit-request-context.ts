import type { Request } from 'express';

export const MAX_AUDIT_IP_LENGTH = 64;
export const MAX_AUDIT_USER_AGENT_LENGTH = 512;

export interface AuditClientContext {
  ip?: string | null;
  userAgent?: string | null;
}

export function auditClientFields(
  context?: AuditClientContext,
): Pick<Required<AuditClientContext>, 'ip' | 'userAgent'> {
  return {
    ip: context?.ip ?? null,
    userAgent: context?.userAgent ?? null,
  };
}

export function auditContextFromRequest(request: Request): AuditClientContext {
  return {
    ip: requestClientIp(request),
    userAgent: requestUserAgent(request),
  };
}

function truncateAuditField(value: string, maxLength: number): string {
  return value.length <= maxLength ? value : value.slice(0, maxLength);
}

function requestClientIp(request: Request): string | null {
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return truncateAuditField(first, MAX_AUDIT_IP_LENGTH);
    }
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    const first = forwarded[0]?.split(',')[0]?.trim();
    if (first) {
      return truncateAuditField(first, MAX_AUDIT_IP_LENGTH);
    }
  }
  if (typeof request.ip === 'string' && request.ip.length > 0) {
    return truncateAuditField(request.ip, MAX_AUDIT_IP_LENGTH);
  }
  const remote = request.socket?.remoteAddress;
  return typeof remote === 'string' && remote.length > 0
    ? truncateAuditField(remote, MAX_AUDIT_IP_LENGTH)
    : null;
}

function requestUserAgent(request: Request): string | null {
  const value = request.headers['user-agent'];
  return typeof value === 'string' && value.length > 0
    ? truncateAuditField(value, MAX_AUDIT_USER_AGENT_LENGTH)
    : null;
}
