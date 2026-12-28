import {
  BadGatewayException,
  BadRequestException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
  OnApplicationBootstrap,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import { Op, type Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import {
  CERT_STORES,
  clampPageLimit,
  normalizeCertificateImportDerBase64,
  type CertStore,
  type CursorPage,
  type ManagedCertificate,
  type ServerManagement,
  type StoredCertificate,
} from '@cryptoarm/contracts';
import { resolveCertificateStatus } from './certificate-expiry';
import { auditClientFields, type AuditClientContext } from '../audit/audit-request-context';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { managedCertificateSchema } from '../server-management/managed-certificate.schema';
import { SERVER_MANAGEMENT } from '../server-management/server-management.tokens';
import { ServerNotConfiguredException } from '../server-management/server-not-configured.error';

export const CERT_SYNC_TTL_MS = 30_000;
const CERT_SYNC_MAX_PAGES = 200;
const CERT_SYNC_PAGE_LIMIT = 100;

export interface CertificateSyncResult {
  synced: number;
  removed: number;
  skipped?: boolean;
}

export interface CertificateActor extends AuditClientContext {
  actorUserId: string;
  actorEmail: string;
}

@Injectable()
export class CertificatesService implements OnApplicationBootstrap {
  private readonly logger = new Logger(CertificatesService.name);
  private lastSyncedAt: number | null = null;
  private syncInFlight: Promise<CertificateSyncResult> | null = null;

  constructor(
    @InjectModel(CertificateMetadata)
    private readonly certificates: typeof CertificateMetadata,
    @Inject(SERVER_MANAGEMENT) private readonly server: ServerManagement,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.autoSyncEnabled()) {
      return;
    }
    void this.syncFromServer({ force: true, strict: false }).catch((error) => {
      this.logger.warn(
        'Initial certificate sync from КриптоАРМ Server failed',
        error instanceof Error ? error.stack : error,
      );
    });
  }

  async upsertFromManaged(input: ManagedCertificate): Promise<StoredCertificate> {
    const parsed = managedCertificateSchema.safeParse(input);
    if (!parsed.success) {
      throw new BadRequestException('Invalid certificate metadata');
    }
    const payload = fromManaged(parsed.data);
    const [row] = await this.certificates.upsert(payload, {
      conflictFields: ['store', 'thumbprint_sha1'],
    });
    return toManaged(row);
  }

  async get(store: CertStore, thumbprintSha1: string): Promise<StoredCertificate> {
    const row = await this.findStored(store, thumbprintSha1);
    if (!row) {
      throw new NotFoundException('Certificate not found');
    }
    return toManaged(row);
  }

  async syncFromServer(options?: {
    force?: boolean;
    strict?: boolean;
  }): Promise<CertificateSyncResult> {
    const force = options?.force ?? false;
    const strict = options?.strict ?? false;

    if (this.syncInFlight) {
      return this.finishSyncAwait(this.syncInFlight, strict);
    }

    if (!force && this.isSyncCacheFresh()) {
      return { synced: 0, removed: 0, skipped: true };
    }

    const run = this.performSyncFromServer(force);
    const inflight = run.finally(() => {
      if (this.syncInFlight === inflight) {
        this.syncInFlight = null;
      }
    });
    this.syncInFlight = inflight;
    return this.finishSyncAwait(inflight, strict);
  }

  async list(
    rawLimit: unknown,
    rawCursor: unknown,
    rawQuery: unknown,
    rawStore: unknown,
  ): Promise<CursorPage<StoredCertificate>> {
    if (this.autoSyncEnabled()) {
      try {
        await this.syncFromServer({ force: false, strict: false });
      } catch (error) {
        this.logger.warn(
          'Certificate list sync skipped after an unexpected error',
          error instanceof Error ? error.stack : error,
        );
      }
    }

    const limit = clampPageLimit(rawLimit);
    const cursor = decodeCursor(rawCursor);
    const q = normalizeSearch(rawQuery);
    const store = parseStore(rawStore);

    const where = {
      ...(store ? { store } : {}),
      ...(cursor ? { id: { [Op.gt]: cursor } } : {}),
      ...(q ? searchWhere(q) : {}),
    };

    const rows = await this.certificates.findAll({
      where,
      order: [['id', 'ASC']],
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((row) => toManaged(row)),
      nextCursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
  }

  async importCertificate(
    actor: CertificateActor,
    input: { store: CertStore; derBase64: string; password?: string },
  ): Promise<StoredCertificate> {
    const derBase64 = normalizeCertificateImportDerBase64(input.derBase64);
    const importPayload = { ...input, derBase64 };

    let managed: ManagedCertificate | undefined;
    let stored: CertificateMetadata | undefined;
    let serverError: unknown;
    try {
      managed = await this.server.importCertificate(importPayload);
    } catch (error) {
      serverError = error;
    }

    try {
      await this.sequelize.transaction(async (transaction) => {
        if (managed) {
          stored = await this.persistManaged(managed, transaction);
          await this.audit.record(importAuditEvent('certificate.import', actor, managed), {
            transaction,
          });
          return;
        }
        await this.audit.record(
          {
            action: 'certificate.import.failed',
            actorUserId: actor.actorUserId,
            actorEmail: actor.actorEmail,
            objectType: 'certificate',
            metadata: {
              store: input.store,
              reason: importFailureReason(serverError),
            },
            ...auditClientFields(actor),
          },
          { transaction },
        );
      });
    } catch (journalError) {
      if (managed && (await this.shouldCompensateServerImport(managed))) {
        try {
          await this.server.deleteCertificate(managed.store, managed.thumbprintSha1);
        } catch (compensationError) {
          this.logger.error(
            `Certificate import compensation failed for ${managed.store}:${managed.thumbprintSha1}`,
            compensationError instanceof Error ? compensationError.stack : compensationError,
          );
        }
      }
      this.logger.error(
        'Certificate import journal write failed',
        journalError instanceof Error ? journalError.stack : journalError,
      );
      throw new InternalServerErrorException('Could not record certificate import in the journal');
    }

    if (!managed || !stored) {
      throw serverError ?? new InternalServerErrorException('Certificate import failed');
    }
    return toManaged(stored);
  }

  async exportCertificate(
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<{ derBase64: string }> {
    const thumb = normalizeThumbprint(thumbprintSha1);
    const row = await this.findStored(store, thumb);
    if (!row) {
      throw new NotFoundException('Certificate not found');
    }
    return this.server.exportCertificate(store, thumb);
  }

  async deleteCertificate(
    actor: CertificateActor,
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<void> {
    const thumb = normalizeThumbprint(thumbprintSha1);
    const row = await this.findStored(store, thumb);
    if (!row) {
      throw new NotFoundException('Certificate not found');
    }
    await this.server.deleteCertificate(store, thumb);
    await this.sequelize.transaction(async (transaction) => {
      await row.destroy({ transaction });
      await this.audit.record(
        {
          action: 'certificate.delete',
          actorUserId: actor.actorUserId,
          actorEmail: actor.actorEmail,
          objectType: 'certificate',
          objectId: `${store}:${thumb}`,
          metadata: certificateMetadata(row),
          ...auditClientFields(actor),
        },
        { transaction },
      );
    });
  }

  async revokeCertificate(
    actor: CertificateActor,
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<void> {
    const thumb = normalizeThumbprint(thumbprintSha1);
    const row = await this.findStored(store, thumb);
    if (!row) {
      throw new NotFoundException('Certificate not found');
    }
    if (row.revokedAt) {
      return;
    }
    await this.server.deleteCertificate(store, thumb);
    await this.sequelize.transaction(async (transaction) => {
      row.revokedAt = new Date();
      await row.save({ transaction });
      await this.audit.record(
        {
          action: 'certificate.revoke',
          actorUserId: actor.actorUserId,
          actorEmail: actor.actorEmail,
          objectType: 'certificate',
          objectId: `${store}:${thumb}`,
          metadata: certificateMetadata(row),
          ...auditClientFields(actor),
        },
        { transaction },
      );
    });
  }

  private async persistManaged(
    managed: ManagedCertificate,
    transaction: Transaction,
  ): Promise<CertificateMetadata> {
    const payload = fromManaged(managed);
    const [row] = await this.certificates.upsert(
      { ...payload, revokedAt: null },
      {
        conflictFields: ['store', 'thumbprint_sha1'],
        transaction,
      },
    );
    return row;
  }

  private async findStored(
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<CertificateMetadata | null> {
    return this.certificates.findOne({
      where: { store, thumbprintSha1: normalizeThumbprint(thumbprintSha1) },
    });
  }

  private autoSyncEnabled(): boolean {
    return process.env.NODE_ENV !== 'test';
  }

  private isSyncCacheFresh(): boolean {
    return this.lastSyncedAt !== null && Date.now() - this.lastSyncedAt < CERT_SYNC_TTL_MS;
  }

  private async finishSyncAwait(
    promise: Promise<CertificateSyncResult>,
    strict: boolean,
  ): Promise<CertificateSyncResult> {
    try {
      return await promise;
    } catch (error) {
      if (strict) {
        throw error;
      }
      if (error instanceof ServerNotConfiguredException) {
        return { synced: 0, removed: 0, skipped: true };
      }
      if (error instanceof BadGatewayException || error instanceof GatewayTimeoutException) {
        this.logger.warn(
          'Certificate sync from КриптоАРМ Server failed; serving cached metadata',
          error instanceof Error ? error.message : error,
        );
        return { synced: 0, removed: 0, skipped: true };
      }
      this.logger.warn(
        'Certificate sync from КриптоАРМ Server failed',
        error instanceof Error ? error.stack : error,
      );
      return { synced: 0, removed: 0, skipped: true };
    }
  }

  private async performSyncFromServer(force: boolean): Promise<CertificateSyncResult> {
    if (!force && this.isSyncCacheFresh()) {
      return { synced: 0, removed: 0, skipped: true };
    }

    const result = await this.fetchAllCertificatesFromServer();
    const fetched = result.items;
    const truncated = result.truncated;

    const valid: ManagedCertificate[] = [];
    let hasInvalidItems = false;
    for (const item of fetched) {
      const parsed = managedCertificateSchema.safeParse(item);
      if (!parsed.success) {
        this.logger.warn('Skipping invalid certificate metadata from КриптоАРМ Server');
        hasInvalidItems = true;
        continue;
      }
      valid.push(parsed.data);
    }

    const keepKeys = new Set(valid.map((cert) => certificateIdentityKey(cert)));
    let synced = 0;
    let removed = 0;
    const allowStaleDeletion = !truncated && !hasInvalidItems;

    await this.sequelize.transaction(async (transaction) => {
      for (const cert of valid) {
        const payload = fromManaged(cert);
        await this.certificates.upsert(
          { ...payload, revokedAt: null },
          {
            conflictFields: ['store', 'thumbprint_sha1'],
            transaction,
          },
        );
        synced += 1;
      }

      if (allowStaleDeletion) {
        const activeRows = await this.certificates.findAll({
          where: { revokedAt: null },
          attributes: ['id', 'store', 'thumbprintSha1'],
          transaction,
        });
        const staleIds = activeRows
          .filter((row) => !keepKeys.has(certificateIdentityKey(row)))
          .map((row) => row.id);
        if (staleIds.length > 0) {
          removed = await this.certificates.destroy({
            where: { id: staleIds },
            transaction,
          });
        }
      }
    });

    this.lastSyncedAt = Date.now();
    return { synced, removed };
  }

  private async fetchAllCertificatesFromServer(): Promise<{
    items: ManagedCertificate[];
    truncated: boolean;
  }> {
    const items: ManagedCertificate[] = [];
    let cursor: string | null = null;
    const seenCursors = new Set<string>();
    let pages = 0;

    while (pages < CERT_SYNC_MAX_PAGES) {
      const page = await this.server.listCertificates({
        cursor,
        limit: CERT_SYNC_PAGE_LIMIT,
      });

      items.push(...page.items);
      pages += 1;

      if (!page.nextCursor) {
        return { items, truncated: false };
      }
      if (seenCursors.has(page.nextCursor)) {
        this.logger.warn(
          'Certificate sync aborted: repeating cursor from КриптоАРМ Server pagination',
        );
        throw new BadGatewayException('Invalid certificate pagination from КриптоАРМ Server');
      }
      seenCursors.add(page.nextCursor);
      cursor = page.nextCursor;
    }

    this.logger.warn(
      `Certificate sync truncated after ${CERT_SYNC_MAX_PAGES} pages; stale metadata rows were not removed`,
    );
    return { items, truncated: true };
  }

  private async shouldCompensateServerImport(managed: ManagedCertificate): Promise<boolean> {
    try {
      const existing = await this.findStored(managed.store, managed.thumbprintSha1);
      if (existing) {
        return false;
      }
      return true;
    } catch (error) {
      this.logger.error(
        `Certificate import compensation skipped: could not read prior DB state for ${managed.store}:${managed.thumbprintSha1}`,
        error instanceof Error ? error.stack : error,
      );
      return false;
    }
  }
}

function importAuditEvent(
  action: 'certificate.import',
  actor: CertificateActor,
  managed: ManagedCertificate,
): {
  action: string;
  actorUserId: string;
  actorEmail: string;
  objectType: string;
  objectId: string;
  metadata: Record<string, unknown>;
} {
  return {
    action,
    actorUserId: actor.actorUserId,
    actorEmail: actor.actorEmail,
    objectType: 'certificate',
    objectId: `${managed.store}:${managed.thumbprintSha1}`,
    metadata: {
      store: managed.store,
      subject: managed.subject,
      serial: managed.serial,
      thumbprintSha1: managed.thumbprintSha1,
    },
    ...auditClientFields(actor),
  };
}

function certificateMetadata(row: CertificateMetadata): Record<string, unknown> {
  return {
    store: row.store,
    subject: row.subject,
    serial: row.serial,
    thumbprintSha1: row.thumbprintSha1,
  };
}

function certificateIdentityKey(input: { store: CertStore; thumbprintSha1: string }): string {
  return `${input.store}:${input.thumbprintSha1.toLowerCase()}`;
}

function importFailureReason(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return 'import_failed';
}

function normalizeThumbprint(thumbprintSha1: string): string {
  return thumbprintSha1.toLowerCase();
}

function fromManaged(
  cert: ManagedCertificate,
): Pick<
  CertificateMetadata,
  | 'store'
  | 'subject'
  | 'issuer'
  | 'serial'
  | 'thumbprintSha1'
  | 'thumbprintSha256'
  | 'signatureAlgorithmOid'
  | 'notBefore'
  | 'notAfter'
  | 'keyUsage'
  | 'hasPrivateKey'
> {
  return {
    store: cert.store,
    subject: cert.subject,
    issuer: cert.issuer,
    serial: cert.serial,
    thumbprintSha1: cert.thumbprintSha1.toLowerCase(),
    thumbprintSha256: cert.thumbprintSha256.toLowerCase(),
    signatureAlgorithmOid: cert.signatureAlgorithmOid,
    notBefore: new Date(cert.notBefore),
    notAfter: new Date(cert.notAfter),
    keyUsage: [...cert.keyUsage],
    hasPrivateKey: cert.hasPrivateKey,
  };
}

export function toManaged(row: CertificateMetadata): StoredCertificate {
  return {
    store: row.store,
    subject: row.subject,
    issuer: row.issuer,
    serial: row.serial,
    thumbprintSha1: row.thumbprintSha1,
    thumbprintSha256: row.thumbprintSha256,
    signatureAlgorithmOid: row.signatureAlgorithmOid,
    notBefore: row.notBefore.toISOString(),
    notAfter: row.notAfter.toISOString(),
    keyUsage: [...row.keyUsage],
    hasPrivateKey: row.hasPrivateKey,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    status: resolveCertificateStatus({
      notAfter: row.notAfter,
      revokedAt: row.revokedAt,
    }),
  };
}

function searchWhere(q: string) {
  const pattern = `%${escapeLikePattern(q)}%`;
  const hex = q.replace(/[^0-9a-f]/gi, '').toLowerCase();
  const thumbConditions =
    hex.length >= 4
      ? [
          { thumbprintSha1: { [Op.iLike]: `%${hex}%` } },
          { thumbprintSha256: { [Op.iLike]: `%${hex}%` } },
        ]
      : [];
  return {
    [Op.or]: [
      { subject: { [Op.iLike]: pattern } },
      { serial: { [Op.iLike]: pattern } },
      ...thumbConditions,
    ],
  };
}

function normalizeSearch(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid search query');
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function parseStoreParam(raw: string): CertStore {
  if (!CERT_STORES.includes(raw as CertStore)) {
    throw new BadRequestException('Invalid certificate store');
  }
  return raw as CertStore;
}

function parseStore(raw: unknown): CertStore | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (raw !== 'ROOT' && raw !== 'CA' && raw !== 'MY') {
    throw new BadRequestException('Invalid certificate store');
  }
  return raw;
}

export function parseThumbprintParam(raw: string): string {
  const thumb = raw.toLowerCase();
  if (!/^[0-9a-f]+$/.test(thumb)) {
    throw new BadRequestException('Invalid thumbprint');
  }
  return thumb;
}

function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}

function decodeCursor(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid cursor');
  }
  const id = Buffer.from(raw, 'base64url').toString('utf8');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return id;
}
