import {
  BadRequestException,
  Inject,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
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
import { certificateImportThumbprintSha1FromDerBase64 } from './certificate-import-thumbprint';
import { resolveCertificateStatus } from './certificate-expiry';
import { auditClientFields, type AuditClientContext } from '../audit/audit-request-context';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { managedCertificateSchema } from '../server-management/managed-certificate.schema';
import { SERVER_MANAGEMENT } from '../server-management/server-management.tokens';

export interface CertificateActor extends AuditClientContext {
  actorUserId: string;
  actorEmail: string;
}

@Injectable()
export class CertificatesService {
  private readonly logger = new Logger(CertificatesService.name);

  constructor(
    @InjectModel(CertificateMetadata)
    private readonly certificates: typeof CertificateMetadata,
    @Inject(SERVER_MANAGEMENT) private readonly server: ServerManagement,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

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

  async list(
    rawLimit: unknown,
    rawCursor: unknown,
    rawQuery: unknown,
    rawStore: unknown,
  ): Promise<CursorPage<StoredCertificate>> {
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
    let importAddsNewCertificateOnServer = true;
    const thumbBeforeImport = certificateImportThumbprintSha1FromDerBase64(derBase64);
    if (thumbBeforeImport) {
      importAddsNewCertificateOnServer = !(await this.certificateKnownBeforeImport(
        input.store,
        thumbBeforeImport,
      ));
    }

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
      if (managed && importAddsNewCertificateOnServer) {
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

  private async certificateKnownBeforeImport(
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<boolean> {
    const thumb = normalizeThumbprint(thumbprintSha1);
    const row = await this.findStored(store, thumb);
    if (row) {
      return true;
    }
    try {
      await this.server.exportCertificate(store, thumb);
      return true;
    } catch {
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
