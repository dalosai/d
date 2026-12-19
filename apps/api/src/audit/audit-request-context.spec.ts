import type { Request } from 'express';
import {
  MAX_AUDIT_IP_LENGTH,
  MAX_AUDIT_USER_AGENT_LENGTH,
  auditContextFromRequest,
} from './audit-request-context';

describe('auditContextFromRequest', () => {
  it('truncates long ip and user-agent values', () => {
    const request = {
      headers: {
        'x-forwarded-for': `${'1'.repeat(100)}, 10.0.0.1`,
        'user-agent': 'x'.repeat(600),
      },
      ip: undefined,
      socket: { remoteAddress: '::1' },
    } as Request;

    const ctx = auditContextFromRequest(request);
    expect(ctx.ip?.length).toBe(MAX_AUDIT_IP_LENGTH);
    expect(ctx.userAgent?.length).toBe(MAX_AUDIT_USER_AGENT_LENGTH);
  });
});
