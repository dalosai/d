/**
 * Boundary between this admin (control plane) and the optional management
 * module inside КриптоАРМ Server. The server is not modified in this repo.
 * Tests of the admin should fake this contract instead of calling a real CSP.
 */

import { z } from 'zod';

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

export const SERVER_EVENT_KINDS = [
  'sign',
  'verify',
  'error',
  'config.applied',
  'config.restart-required',
] as const;
export type ServerEventKind = (typeof SERVER_EVENT_KINDS)[number];

/** Max nesting depth for one metadata value (root object depth = 1). */
export const SERVER_EVENT_METADATA_MAX_DEPTH = 5;

/** Max keys per object or elements per array in event metadata. */
export const SERVER_EVENT_METADATA_MAX_COLLECTION_ENTRIES = 100;

const serverEventMetadataScalarSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

type ServerEventMetadataJson =
  | string
  | number
  | boolean
  | null
  | ServerEventMetadataJson[]
  | { [key: string]: ServerEventMetadataJson };

function serverEventMetadataJsonSchema(remainingDepth: number): z.ZodType<ServerEventMetadataJson> {
  if (remainingDepth <= 1) {
    return serverEventMetadataScalarSchema;
  }
  const nested = z.lazy(() => serverEventMetadataJsonSchema(remainingDepth - 1));
  return z.union([
    serverEventMetadataScalarSchema,
    z.array(nested).max(SERVER_EVENT_METADATA_MAX_COLLECTION_ENTRIES),
    z
      .record(nested)
      .refine(
        (record) => Object.keys(record).length <= SERVER_EVENT_METADATA_MAX_COLLECTION_ENTRIES,
        { message: 'Too many metadata object keys' },
      ),
  ]);
}

const serverEventMetadataValueSchema = serverEventMetadataJsonSchema(
  SERVER_EVENT_METADATA_MAX_DEPTH,
);

const serverEventMetadataSchema = z
  .record(serverEventMetadataValueSchema)
  .refine((record) => Object.keys(record).length <= SERVER_EVENT_METADATA_MAX_COLLECTION_ENTRIES, {
    message: 'Too many metadata keys',
  });

export const serverEventSchema = z.object({
  id: z.string().min(1).max(256),
  occurredAt: z.string().datetime({ offset: true }),
  kind: z.enum(SERVER_EVENT_KINDS),
  message: z.string().min(1).max(8192),
  /** Client IP of the caller to КриптоАРМ Server (when known). */
  ip: z.string().max(128).nullable().optional(),
  /** Client User-Agent of the caller to КриптоАРМ Server (when known). */
  userAgent: z.string().max(512).nullable().optional(),
  metadata: serverEventMetadataSchema.optional(),
});

export const ingestServerEventsRequestSchema = z.object({
  events: z.array(serverEventSchema).max(500),
});

export const ingestServerEventsResponseSchema = z.object({
  accepted: z.number().int().nonnegative(),
});

export type ServerEvent = z.infer<typeof serverEventSchema>;

export type IngestServerEventsRequest = z.infer<typeof ingestServerEventsRequestSchema>;
export type IngestServerEventsResponse = z.infer<typeof ingestServerEventsResponseSchema>;

/** Maps a server event kind to the journal `action` column. */
export function serverEventAction(kind: ServerEventKind): string {
  return `server.${kind}`;
}

export const SERVER_EVENT_OBJECT_TYPE = 'server.event' as const;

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
