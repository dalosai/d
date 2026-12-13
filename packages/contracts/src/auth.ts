import { z } from 'zod';
import type { CertStore } from './management';

/** Named assignments. Authorization checks permissions, not these names. */
export const ROLES = ['ADMIN', 'OPERATOR'] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  'settings.read',
  'settings.write',
  'settings.secrets.reveal',
  'certificates.read',
  'certificates.export',
  'certificates.import',
  'certificates.import.ca',
  'certificates.delete',
  'certificates.revoke',
  'journal.read',
  'journal.export',
  'users.read',
  'users.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL_PERMISSIONS: readonly Permission[] = PERMISSIONS;

/**
 * Operator may read settings (secrets stay masked), read and export certificates,
 * import root and user certificates, and read the journal.
 * Import is allowed only together with an audit event; that write is mandatory in the API.
 * Delete, revoke, settings edits, secret reveal and user management stay on admin.
 */
const OPERATOR_PERMISSIONS: readonly Permission[] = [
  'settings.read',
  'certificates.read',
  'certificates.export',
  'certificates.import',
  'journal.read',
];

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  ADMIN: ALL_PERMISSIONS,
  OPERATOR: OPERATOR_PERMISSIONS,
};

export function permissionsFor(role: Role): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

/** Stable API error code when import into CA is denied. */
export const CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE = 'certificate_import_ca_forbidden';

/** Operator may import into ROOT and MY; CA requires `certificates.import.ca` (admin). */
export function canImportCertificateToStore(role: Role, store: CertStore): boolean {
  if (store === 'CA') {
    return hasPermission(role, 'certificates.import.ca');
  }
  return hasPermission(role, 'certificates.import');
}

export interface OidcRoleMapping {
  /** Claim that carries group or permission names. КриптоАРМ ID publishes `permissions`. */
  claim: string;
  adminValues: readonly string[];
  operatorValues: readonly string[];
  /** Used only when no value matches. Null means fail closed. */
  defaultRole: Role | null;
}

function claimValues(raw: unknown): string[] {
  if (typeof raw === 'string') {
    return raw
      .split(',')
      .map((part) => part.trim())
      .filter(Boolean);
  }
  if (Array.isArray(raw)) {
    return raw
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim());
  }
  return [];
}

function matches(values: readonly string[], expected: readonly string[]): boolean {
  const wanted = new Set(expected.map((item) => item.toLowerCase()));
  return values.some((value) => wanted.has(value.toLowerCase()));
}

/** Admin values win over operator values. Unknown claims do not grant a role. */
export function resolveOidcRole(rawClaim: unknown, mapping: OidcRoleMapping): Role | null {
  const values = claimValues(rawClaim);
  if (matches(values, mapping.adminValues)) {
    return 'ADMIN';
  }
  if (matches(values, mapping.operatorValues)) {
    return 'OPERATOR';
  }
  return mapping.defaultRole;
}

export const loginRequestSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const loginResponseSchema = z.object({
  accessToken: z.string().min(1),
  tokenType: z.literal('Bearer'),
  expiresIn: z.number().int().positive(),
});
export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const changePasswordRequestSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(256),
});
export type ChangePasswordRequest = z.infer<typeof changePasswordRequestSchema>;

export const authUserSchema = z.object({
  id: z.string().min(1),
  email: z.string().email(),
  role: z.enum(ROLES),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authProvidersSchema = z.object({
  local: z.literal(true),
  oidc: z.boolean(),
});
export type AuthProviders = z.infer<typeof authProvidersSchema>;

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
  db: z.literal('up'),
});
export type HealthResponse = z.infer<typeof healthResponseSchema>;
