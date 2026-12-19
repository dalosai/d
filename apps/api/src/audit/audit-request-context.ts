import type { Request } from 'express';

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

function requestClientIp(request: Request): string | null {
  const forwarded = request.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.length > 0) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    const first = forwarded[0]?.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  if (typeof request.ip === 'string' && request.ip.length > 0) {
    return request.ip;
  }
  const remote = request.socket?.remoteAddress;
  return typeof remote === 'string' && remote.length > 0 ? remote : null;
}

function requestUserAgent(request: Request): string | null {
  const value = request.headers['user-agent'];
  return typeof value === 'string' && value.length > 0 ? value : null;
}
