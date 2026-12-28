import { z } from 'zod';
import { decodeSettingsEncryptionKey } from '../settings/settings-encryption';

const emptyToUndefined = (value: unknown): unknown => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
};

const optionalString = z.preprocess(emptyToUndefined, z.string().min(1).optional());
const optionalUrl = z.preprocess(emptyToUndefined, z.string().url().optional());
const optionalEmail = z.preprocess(emptyToUndefined, z.string().email().optional());

const booleanFromEnv = (defaultValue: boolean) =>
  z.preprocess((value) => {
    if (value === undefined || value === null || value === '') {
      return defaultValue;
    }
    if (typeof value === 'boolean') {
      return value;
    }
    if (typeof value === 'string') {
      const normalized = value.trim().toLowerCase();
      if (['1', 'true', 'yes', 'on'].includes(normalized)) {
        return true;
      }
      if (['0', 'false', 'no', 'off'].includes(normalized)) {
        return false;
      }
    }
    return value;
  }, z.boolean());

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    DATABASE_URL: z.string().min(1),
    JWT_SECRET: z.string().min(32),
    JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
    JWT_REFRESH_TTL_SECONDS: z.coerce.number().int().positive().default(1_209_600),
    ADMIN_EMAIL: optionalEmail,
    ADMIN_PASSWORD: z.preprocess(emptyToUndefined, z.string().min(8).optional()),
    CORS_ORIGIN: z.string().default('http://localhost:5173'),
    OIDC_DISCOVERY_URL: optionalUrl,
    OIDC_CLIENT_ID: optionalString,
    OIDC_CLIENT_SECRET: optionalString,
    OIDC_REDIRECT_URI: optionalUrl,
    OIDC_SCOPES: z.string().min(1).default('openid profile email'),
    OIDC_ISSUER: optionalUrl,
    OIDC_ROLE_CLAIM: z.string().min(1).default('permissions'),
    OIDC_ADMIN_VALUES: z.string().default(''),
    OIDC_OPERATOR_VALUES: z.string().default(''),
    OIDC_DEFAULT_ROLE: z.preprocess(emptyToUndefined, z.enum(['ADMIN', 'OPERATOR']).optional()),
    OIDC_AUTO_CREATE: booleanFromEnv(true),
    CRYPTOARM_SERVER_URL: optionalUrl,
    MANAGEMENT_TOKEN: z.preprocess(emptyToUndefined, z.string().min(16).optional()),
    SETTINGS_ENCRYPTION_KEY: optionalString,
    SWAGGER_ENABLED: booleanFromEnv(true),
  })
  .superRefine((env, ctx) => {
    const hasEmail = Boolean(env.ADMIN_EMAIL);
    const hasPassword = Boolean(env.ADMIN_PASSWORD);
    if (hasEmail !== hasPassword) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'ADMIN_EMAIL and ADMIN_PASSWORD must be set together',
        path: ['ADMIN_EMAIL'],
      });
    }

    const oidcParts = [
      env.OIDC_DISCOVERY_URL,
      env.OIDC_CLIENT_ID,
      env.OIDC_CLIENT_SECRET,
      env.OIDC_REDIRECT_URI,
    ];
    const setCount = oidcParts.filter(Boolean).length;
    if (setCount !== 0 && setCount !== oidcParts.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'OIDC_DISCOVERY_URL, OIDC_CLIENT_ID, OIDC_CLIENT_SECRET and OIDC_REDIRECT_URI must be set together',
        path: ['OIDC_DISCOVERY_URL'],
      });
    }

    const hasServerUrl = Boolean(env.CRYPTOARM_SERVER_URL);
    const hasManagementToken = Boolean(env.MANAGEMENT_TOKEN);
    if (hasServerUrl !== hasManagementToken) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'CRYPTOARM_SERVER_URL and MANAGEMENT_TOKEN must be set together',
        path: ['CRYPTOARM_SERVER_URL'],
      });
    }

    if (setCount === oidcParts.length) {
      const mapped =
        splitList(env.OIDC_ADMIN_VALUES).length > 0 ||
        splitList(env.OIDC_OPERATOR_VALUES).length > 0 ||
        Boolean(env.OIDC_DEFAULT_ROLE);
      if (!mapped) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'OIDC role mapping is empty: set OIDC_ADMIN_VALUES, OIDC_OPERATOR_VALUES or OIDC_DEFAULT_ROLE',
          path: ['OIDC_ADMIN_VALUES'],
        });
      }
    }

    if (env.NODE_ENV === 'production' && !env.SETTINGS_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'SETTINGS_ENCRYPTION_KEY is required in production',
        path: ['SETTINGS_ENCRYPTION_KEY'],
      });
    }
    if (env.SETTINGS_ENCRYPTION_KEY) {
      try {
        decodeSettingsEncryptionKey(env.SETTINGS_ENCRYPTION_KEY);
      } catch (error) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: error instanceof Error ? error.message : 'Invalid SETTINGS_ENCRYPTION_KEY',
          path: ['SETTINGS_ENCRYPTION_KEY'],
        });
      }
    }
  });

export type AppEnv = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment: ${details}`);
  }
  return parsed.data;
}

export function oidcEnabled(env: AppEnv): boolean {
  return Boolean(
    env.OIDC_DISCOVERY_URL && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET && env.OIDC_REDIRECT_URI,
  );
}

export function splitList(value: string | undefined): string[] {
  if (!value) {
    return [];
  }
  return value
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
}

export function corsOrigins(env: AppEnv): string[] {
  return env.CORS_ORIGIN.split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}
