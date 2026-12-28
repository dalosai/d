import { oidcEnabled, validateEnv } from './env';

const base = {
  DATABASE_URL: 'postgresql://cryptoarm:cryptoarm@localhost:5432/cryptoarm',
  JWT_SECRET: 'unit-test-secret-must-be-32-characters',
};

describe('validateEnv', () => {
  it('applies defaults', () => {
    const env = validateEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    expect(env.JWT_REFRESH_TTL_SECONDS).toBe(1_209_600);
    expect(env.OIDC_SCOPES).toBe('openid profile email');
    expect(env.OIDC_AUTO_CREATE).toBe(true);
    expect(env.SWAGGER_ENABLED).toBe(true);
    expect(oidcEnabled(env)).toBe(false);
  });

  it('parses SWAGGER_ENABLED', () => {
    expect(validateEnv({ ...base, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED).toBe(false);
    expect(validateEnv({ ...base, SWAGGER_ENABLED: '0' }).SWAGGER_ENABLED).toBe(false);
  });

  it('treats blank optional values as unset', () => {
    const env = validateEnv({ ...base, OIDC_DISCOVERY_URL: '  ', ADMIN_EMAIL: '' });
    expect(env.OIDC_DISCOVERY_URL).toBeUndefined();
    expect(env.ADMIN_EMAIL).toBeUndefined();
  });

  it('rejects a partial bootstrap admin', () => {
    expect(() => validateEnv({ ...base, ADMIN_EMAIL: 'admin@example.com' })).toThrow(
      /ADMIN_EMAIL and ADMIN_PASSWORD/,
    );
  });

  it('rejects a partial OIDC client', () => {
    expect(() =>
      validateEnv({
        ...base,
        OIDC_DISCOVERY_URL: 'https://id.cryptoarm.ru/.well-known/openid-configuration',
      }),
    ).toThrow(/OIDC_DISCOVERY_URL/);
  });

  it('accepts a complete КриптоАРМ ID client', () => {
    const env = validateEnv({
      ...base,
      OIDC_DISCOVERY_URL: 'https://id.cryptoarm.ru/.well-known/openid-configuration',
      OIDC_CLIENT_ID: 'console',
      OIDC_CLIENT_SECRET: 'secret',
      OIDC_REDIRECT_URI: 'http://localhost:5173/auth/oidc/callback',
      OIDC_ISSUER: 'https://id.cryptoarm.ru',
      OIDC_ADMIN_VALUES: 'system-admin',
      OIDC_OPERATOR_VALUES: 'operator',
    });
    expect(oidcEnabled(env)).toBe(true);
    expect(env.OIDC_ROLE_CLAIM).toBe('permissions');
  });

  it('rejects an enabled OIDC client without a role mapping', () => {
    expect(() =>
      validateEnv({
        ...base,
        OIDC_DISCOVERY_URL: 'https://id.cryptoarm.ru/.well-known/openid-configuration',
        OIDC_CLIENT_ID: 'console',
        OIDC_CLIENT_SECRET: 'secret',
        OIDC_REDIRECT_URI: 'http://localhost:5173/auth/oidc/callback',
      }),
    ).toThrow(/role mapping/);
  });

  it('allows a standalone admin with no server URL', () => {
    const env = validateEnv(base);
    expect(env.CRYPTOARM_SERVER_URL).toBeUndefined();
    expect(env.MANAGEMENT_TOKEN).toBeUndefined();
  });

  it('accepts a paired server URL and management token', () => {
    const env = validateEnv({
      ...base,
      CRYPTOARM_SERVER_URL: 'http://cryptoarm.server:3037',
      MANAGEMENT_TOKEN: 'dev-management-token',
    });
    expect(env.CRYPTOARM_SERVER_URL).toBe('http://cryptoarm.server:3037');
  });

  it('rejects a server URL without a token', () => {
    expect(() =>
      validateEnv({ ...base, CRYPTOARM_SERVER_URL: 'https://cryptoarm.example:3037' }),
    ).toThrow(/CRYPTOARM_SERVER_URL and MANAGEMENT_TOKEN/);
  });

  it('rejects a short JWT secret', () => {
    expect(() => validateEnv({ ...base, JWT_SECRET: 'short' })).toThrow(/JWT_SECRET/);
  });

  it('requires SETTINGS_ENCRYPTION_KEY in production', () => {
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(
      /SETTINGS_ENCRYPTION_KEY/,
    );
  });

  it('accepts a valid SETTINGS_ENCRYPTION_KEY', () => {
    const env = validateEnv({
      ...base,
      SETTINGS_ENCRYPTION_KEY: 'd8062649ce7b0bf3d216d8617551494ab294ee6ec1eb3716f30e0085a9c7e4fc',
    });
    expect(env.SETTINGS_ENCRYPTION_KEY).toBe(
      'd8062649ce7b0bf3d216d8617551494ab294ee6ec1eb3716f30e0085a9c7e4fc',
    );
  });

  it('rejects an invalid SETTINGS_ENCRYPTION_KEY length', () => {
    expect(() => validateEnv({ ...base, SETTINGS_ENCRYPTION_KEY: 'tooshort' })).toThrow(
      /SETTINGS_ENCRYPTION_KEY/,
    );
  });
});
