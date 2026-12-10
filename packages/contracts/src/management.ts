/**
 * Boundary between this admin (control plane) and the optional management
 * module inside КриптоАРМ Server. The server is not modified in this repo.
 * Tests of the admin should fake this contract instead of calling a real CSP.
 */

export const CERT_STORES = ['ROOT', 'CA', 'MY'] as const;
export type CertStore = (typeof CERT_STORES)[number];

export type SettingApply = 'hot' | 'restart' | 'entrypoint';

export interface EffectiveConfig {
  revision: number;
  /** Desired values. Absent key means "leave the server env fallback". */
  values: Record<string, string>;
  restartRequired: string[];
  entrypointRequired: string[];
}

export const CERTIFICATE_STATUSES = ['valid', 'expiring', 'expired', 'revoked'] as const;
export type CertificateStatus = (typeof CERTIFICATE_STATUSES)[number];

export interface ManagedCertificate {
  store: CertStore;
  subject: string;
  issuer: string;
  serial: string;
  thumbprintSha1: string;
  thumbprintSha256: string;
  signatureAlgorithmOid: string;
  notBefore: string;
  notAfter: string;
  keyUsage: string[];
  hasPrivateKey: boolean;
}

/** Certificate metadata stored in the admin DB, including derived status. */
export interface StoredCertificate extends ManagedCertificate {
  status: CertificateStatus;
  revokedAt: string | null;
}

export interface CertStorePage {
  items: ManagedCertificate[];
  nextCursor: string | null;
}

export interface ServerEvent {
  occurredAt: string;
  kind: 'sign' | 'verify' | 'error' | 'config.applied' | 'config.restart-required';
  message: string;
  metadata?: Record<string, string | number | boolean | null>;
}

/** What the admin calls on the server management module. */
export interface ServerManagement {
  pullAppliedRevision(): Promise<number | null>;
  listCertificates(query: {
    store?: CertStore;
    q?: string;
    cursor: string | null;
    limit: number;
  }): Promise<CertStorePage>;
  importCertificate(input: {
    store: CertStore;
    derBase64: string;
    password?: string;
  }): Promise<ManagedCertificate>;
  exportCertificate(store: CertStore, thumbprintSha1: string): Promise<{ derBase64: string }>;
  deleteCertificate(store: CertStore, thumbprintSha1: string): Promise<void>;
}

/** What the server calls on the admin. */
export interface AdminManagement {
  getEffectiveConfig(): Promise<EffectiveConfig>;
  waitForConfigChange(sinceRevision: number, signal?: AbortSignal): Promise<EffectiveConfig>;
  ingestEvents(events: ServerEvent[]): Promise<{ accepted: number }>;
}
