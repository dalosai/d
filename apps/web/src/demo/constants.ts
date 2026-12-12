import type { Role } from '@cryptoarm/contracts';

export const DEMO_PASSWORD = 'DemoPass123!';

export const DEMO_USERS = {
  admin: {
    id: '00000000-0000-4000-8000-000000000001',
    email: 'admin@example.com',
    role: 'ADMIN' as Role,
  },
  operator: {
    id: '00000000-0000-4000-8000-000000000002',
    email: 'operator@example.com',
    role: 'OPERATOR' as Role,
  },
} as const;

export const DEMO_ACCESS_TOKEN_PREFIX = 'demo.v1.';

export function demoAccessToken(userId: string): string {
  return `${DEMO_ACCESS_TOKEN_PREFIX}${userId}`;
}

export function parseDemoAccessToken(token: string | null): string | null {
  if (!token?.startsWith(DEMO_ACCESS_TOKEN_PREFIX)) {
    return null;
  }
  const userId = token.slice(DEMO_ACCESS_TOKEN_PREFIX.length);
  return userId.length > 0 ? userId : null;
}
