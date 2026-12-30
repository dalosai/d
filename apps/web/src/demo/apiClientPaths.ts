/**
 * Relative API paths the web client calls (see apps/web/src/api and authApi).
 * Demo MSW handlers should cover each entry.
 */
export const API_CLIENT_PATHS = [
  'GET /api/auth/providers',
  'POST /api/auth/login',
  'POST /api/auth/refresh',
  'POST /api/auth/logout',
  'GET /api/auth/me',
  'POST /api/auth/password',
  'GET /api/auth/oidc/callback',
  'GET /api/settings',
  'PATCH /api/settings',
  'GET /api/settings/:key/secret',
  'GET /api/settings/:key/history',
  'GET /api/certificates',
  'POST /api/certificates/sync',
  'POST /api/certificates/import',
  'GET /api/certificates/:store/:thumbprint',
  'GET /api/certificates/:store/:thumbprint/export',
  'DELETE /api/certificates/:store/:thumbprint',
  'POST /api/certificates/:store/:thumbprint/revoke',
  'GET /api/stats',
  'GET /api/audit-events',
  'GET /api/audit-events/export',
  'GET /api/users',
  'POST /api/users',
  'PATCH /api/users/:id',
] as const;
