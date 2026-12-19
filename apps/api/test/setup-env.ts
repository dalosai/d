process.env.NODE_ENV = 'test';
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://cryptoarm:cryptoarm@127.0.0.1:5432/cryptoarm_test';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'unit-test-secret-must-be-32-characters';
process.env.JWT_ACCESS_TTL_SECONDS = process.env.JWT_ACCESS_TTL_SECONDS ?? '900';
process.env.ADMIN_EMAIL = process.env.ADMIN_EMAIL ?? 'admin@example.com';
process.env.ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ?? 'ChangeMe123!';
process.env.CORS_ORIGIN = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
process.env.CRYPTOARM_SERVER_URL = process.env.CRYPTOARM_SERVER_URL ?? 'http://127.0.0.1:3037';
process.env.MANAGEMENT_TOKEN = process.env.MANAGEMENT_TOKEN ?? 'integration-mgmt-token-ok';
process.env.SETTINGS_ENCRYPTION_KEY =
  process.env.SETTINGS_ENCRYPTION_KEY ??
  'd8062649ce7b0bf3d216d8617551494ab294ee6ec1eb3716f30e0085a9c7e4fc';
