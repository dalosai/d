import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import {
  clampPageLimit,
  type CertStore,
  type CursorPage,
  type ManagedCertificate,
} from '@cryptoarm/contracts';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { managedCertificateSchema } from '../server-management/managed-certificate.schema';

@Injectable()
export class CertificatesService {
  constructor(
    @InjectModel(CertificateMetadata)
    private readonly certificates: typeof CertificateMetadata,
  ) {}

  async upsertFromManaged(input: ManagedCertificate): Promise<ManagedCertificate> {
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

  async list(
    rawLimit: unknown,
    rawCursor: unknown,
    rawQuery: unknown,
    rawStore: unknown,
  ): Promise<CursorPage<ManagedCertificate>> {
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

export function toManaged(row: CertificateMetadata): ManagedCertificate {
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

function parseStore(raw: unknown): CertStore | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (raw !== 'ROOT' && raw !== 'CA' && raw !== 'MY') {
    throw new BadRequestException('Invalid certificate store');
  }
  return raw;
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
