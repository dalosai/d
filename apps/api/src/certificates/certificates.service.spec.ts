import { createHash } from 'node:crypto';
import { BadGatewayException, GatewayTimeoutException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Test } from '@nestjs/testing';
import type { ManagedCertificate } from '@cryptoarm/contracts';
import { AUDIT_RECORDER } from '../audit/audit-recorder';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { SERVER_MANAGEMENT } from '../server-management/server-management.tokens';
import { ServerNotConfiguredException } from '../server-management/server-not-configured.error';
import { CertificatesService, escapeLikePattern, toManaged } from './certificates.service';

const sample: ManagedCertificate = {
  store: 'MY',
  subject: 'CN=Alice',
  issuer: 'CN=Test CA',
  serial: '01AB',
  thumbprintSha1: 'AA11',
  thumbprintSha256: 'BB22',
  signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
  notBefore: '2025-01-01T00:00:00.000Z',
  notAfter: '2030-01-01T00:00:00.000Z',
  keyUsage: ['digitalSignature'],
  hasPrivateKey: true,
};

describe('CertificatesService', () => {
  let service: CertificatesService;
  const upsert = jest.fn();
  const findAll = jest.fn();
  const findOne = jest.fn();
  const destroy = jest.fn().mockResolvedValue(0);
  const save = jest.fn();
  const importCertificate = jest.fn();
  const exportCertificate = jest.fn();
  const deleteCertificate = jest.fn();
  const listCertificates = jest.fn();
  const record = jest.fn();
  const transaction = jest.fn();

  const actor = { actorUserId: 'user-1', actorEmail: 'op@example.com' };
  const originalNodeEnv = process.env.NODE_ENV;

  beforeEach(async () => {
    process.env.NODE_ENV = 'development';
    upsert.mockReset();
    findAll.mockReset();
    findOne.mockReset();
    destroy.mockReset();
    destroy.mockResolvedValue(0);
    save.mockReset();
    importCertificate.mockReset();
    exportCertificate.mockReset();
    deleteCertificate.mockReset();
    listCertificates.mockReset();
    record.mockReset();
    transaction.mockReset();
    transaction.mockImplementation(async (callback: (t: object) => Promise<void>) => callback({}));
    findOne.mockResolvedValue(null);
    findAll.mockResolvedValue([]);

    const moduleRef = await Test.createTestingModule({
      providers: [
        CertificatesService,
        {
          provide: getModelToken(CertificateMetadata),
          useValue: { upsert, findAll, findOne, destroy },
        },
        {
          provide: SERVER_MANAGEMENT,
          useValue: { importCertificate, exportCertificate, deleteCertificate, listCertificates },
        },
        {
          provide: AUDIT_RECORDER,
          useValue: { record },
        },
        {
          provide: getConnectionToken(),
          useValue: { transaction },
        },
      ],
    }).compile();

    service = moduleRef.get(CertificatesService);
  });

  afterEach(() => {
    process.env.NODE_ENV = originalNodeEnv;
    jest.useRealTimers();
  });

  it('upserts metadata from a management module certificate', async () => {
    const row = {
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
      notBefore: new Date(sample.notBefore),
      notAfter: new Date(sample.notAfter),
      revokedAt: null,
    };
    upsert.mockResolvedValue([row]);

    const result = await service.upsertFromManaged(sample);

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ thumbprintSha1: 'aa11', thumbprintSha256: 'bb22' }),
      { conflictFields: ['store', 'thumbprint_sha1'] },
    );
    expect(result.subject).toBe('CN=Alice');
    expect(result.thumbprintSha1).toBe('aa11');
    expect(result.status).toBe('valid');
    expect(result.revokedAt).toBeNull();
  });

  it('rejects invalid certificate metadata on upsert', async () => {
    await expect(
      service.upsertFromManaged({ ...sample, thumbprintSha1: 'not-hex!' }),
    ).rejects.toThrow('Invalid certificate metadata');
    expect(upsert).not.toHaveBeenCalled();
  });

  it('escapes LIKE metacharacters in search', () => {
    expect(escapeLikePattern('100%_done\\')).toBe('100\\%\\_done\\\\');
  });

  it('lists stored certificates with a cursor page', async () => {
    const row = {
      id: '00000000-0000-4000-8000-000000000001',
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
      notBefore: new Date(sample.notBefore),
      notAfter: new Date(sample.notAfter),
      revokedAt: null,
    };
    findAll.mockResolvedValue([row]);

    const page = await service.list(10, null, null, null);

    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        limit: 11,
        order: [['id', 'ASC']],
      }),
    );
  });

  it('passes escaped LIKE pattern when searching', async () => {
    findAll.mockResolvedValue([]);
    await service.list(10, null, '50%_off', null);
    const where = findAll.mock.calls[0]?.[0]?.where as {
      [Op.or]: Array<{ subject: { [Op.iLike]: string } }>;
    };
    expect(where[Op.or][0].subject[Op.iLike]).toBe('%50\\%\\_off%');
  });

  it('records journal and metadata after a successful import', async () => {
    importCertificate.mockResolvedValue({
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
    });
    const row = {
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
      notBefore: new Date(sample.notBefore),
      notAfter: new Date(sample.notAfter),
      revokedAt: null,
    };
    upsert.mockResolvedValue([row]);

    const result = await service.importCertificate(actor, { store: 'MY', derBase64: 'AQID' });

    expect(result.thumbprintSha1).toBe('aa11');
    expect(result.status).toBe('valid');
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ revokedAt: null }),
      expect.any(Object),
    );
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'certificate.import' }),
      expect.any(Object),
    );
  });

  it('skips compensation on PFX re-import when DB already has the server certificate thumbprint', async () => {
    const pfxPayloadBase64 = Buffer.from('pfx-container-payload').toString('base64');
    const payloadSha1 = createHash('sha1').update('pfx-container-payload').digest('hex');
    const certificateThumbprint = 'deadbeefcafe0001';
    expect(certificateThumbprint).not.toBe(payloadSha1);

    importCertificate.mockResolvedValue({
      ...sample,
      store: 'MY',
      thumbprintSha1: certificateThumbprint,
      thumbprintSha256: 'bb22',
      hasPrivateKey: true,
    });
    findOne.mockResolvedValue({
      store: 'MY',
      thumbprintSha1: certificateThumbprint,
      revokedAt: null,
    });
    record.mockRejectedValue(new Error('journal unavailable'));

    await expect(
      service.importCertificate(actor, {
        store: 'MY',
        derBase64: pfxPayloadBase64,
        password: 'pfx-secret',
      }),
    ).rejects.toThrow('Could not record certificate import in the journal');

    expect(findOne).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { store: 'MY', thumbprintSha1: certificateThumbprint },
      }),
    );
    expect(deleteCertificate).not.toHaveBeenCalled();
    expect(exportCertificate).not.toHaveBeenCalled();
  });

  it('skips compensation when the prior DB lookup fails', async () => {
    importCertificate.mockResolvedValue({
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
    });
    findOne.mockRejectedValue(new Error('db unavailable'));
    record.mockRejectedValue(new Error('journal unavailable'));

    await expect(
      service.importCertificate(actor, { store: 'MY', derBase64: 'AQID' }),
    ).rejects.toThrow('Could not record certificate import in the journal');

    expect(deleteCertificate).not.toHaveBeenCalled();
  });

  it('compensates on the server when the journal write fails after import', async () => {
    importCertificate.mockResolvedValue({
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
    });
    record.mockRejectedValue(new Error('journal unavailable'));

    await expect(
      service.importCertificate(actor, { store: 'MY', derBase64: 'AQID' }),
    ).rejects.toThrow('Could not record certificate import in the journal');

    expect(deleteCertificate).toHaveBeenCalledWith('MY', 'aa11');
    expect(upsert).toHaveBeenCalled();
  });

  it('syncs certificates from all server stores across pages', async () => {
    const rootCert: ManagedCertificate = { ...sample, store: 'ROOT', thumbprintSha1: 'CC11' };
    const caCert: ManagedCertificate = { ...sample, store: 'CA', thumbprintSha1: 'DD22' };
    listCertificates
      .mockResolvedValueOnce({ items: [rootCert], nextCursor: 'page-2' })
      .mockResolvedValueOnce({ items: [caCert, sample], nextCursor: null });
    upsert.mockResolvedValue([{}]);

    const result = await service.syncFromServer({ force: true, strict: true });

    expect(result).toEqual({ synced: 3, removed: 0 });
    expect(listCertificates).toHaveBeenCalledTimes(2);
    expect(listCertificates.mock.calls[0]?.[0]).toEqual({ cursor: null, limit: 100 });
    expect(listCertificates.mock.calls[1]?.[0]).toEqual({ cursor: 'page-2', limit: 100 });
    expect(upsert).toHaveBeenCalledTimes(3);
    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ store: 'ROOT', revokedAt: null }),
      expect.objectContaining({ conflictFields: ['store', 'thumbprint_sha1'] }),
    );
  });

  it('removes stale active rows not returned by the server during sync', async () => {
    listCertificates.mockResolvedValue({
      items: [{ ...sample, thumbprintSha1: 'AA11' }],
      nextCursor: null,
    });
    upsert.mockResolvedValue([{}]);
    findAll.mockResolvedValue([
      { id: 'active-stale', store: 'MY', thumbprintSha1: 'ff00' },
      { id: 'kept', store: 'MY', thumbprintSha1: 'aa11' },
    ]);
    destroy.mockResolvedValueOnce(1);

    const result = await service.syncFromServer({ force: true, strict: true });

    expect(result.removed).toBe(1);
    expect(destroy).toHaveBeenCalledWith({
      where: { id: ['active-stale'] },
      transaction: expect.any(Object),
    });
  });

  it('skips sync within the TTL unless force is set', async () => {
    (service as CertificatesService & { lastSyncedAt: number | null }).lastSyncedAt = Date.now();
    const cached = await service.syncFromServer({ force: false, strict: true });
    expect(cached).toEqual({ synced: 0, removed: 0, skipped: true });
    expect(listCertificates).not.toHaveBeenCalled();
  });

  it('clears syncInFlight so a second sequential sync hits the server again', async () => {
    listCertificates.mockResolvedValue({ items: [sample], nextCursor: null });
    upsert.mockResolvedValue([{}]);

    await service.syncFromServer({ force: true, strict: true });
    listCertificates.mockClear();
    await service.syncFromServer({ force: true, strict: true });

    expect(listCertificates).toHaveBeenCalledTimes(1);
    expect(service['syncInFlight']).toBeNull();
  });

  it('rejects strict sync joining an in-flight non-strict sync that fails on the server', async () => {
    let rejectList!: (error: Error) => void;
    listCertificates.mockReturnValueOnce(
      new Promise((_resolve, reject) => {
        rejectList = reject;
      }),
    );

    const nonStrict = service.syncFromServer({ force: true, strict: false });
    const strict = service.syncFromServer({ force: true, strict: true });
    rejectList(new BadGatewayException('upstream'));

    await expect(strict).rejects.toBeInstanceOf(BadGatewayException);
    await expect(nonStrict).resolves.toEqual({ synced: 0, removed: 0, skipped: true });
    expect(listCertificates).toHaveBeenCalledTimes(1);
  });

  it('does not delete revoked rows when removing stale active metadata', async () => {
    listCertificates.mockResolvedValue({
      items: [{ ...sample, thumbprintSha1: 'AA11' }],
      nextCursor: null,
    });
    upsert.mockResolvedValue([{}]);
    findAll.mockResolvedValue([
      { id: 'active-stale', store: 'MY', thumbprintSha1: 'ff00' },
      { id: 'still-active', store: 'MY', thumbprintSha1: 'aa11' },
    ]);
    destroy.mockResolvedValueOnce(1);

    await service.syncFromServer({ force: true, strict: true });

    expect(findAll).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { revokedAt: null },
      }),
    );
    expect(destroy).toHaveBeenCalledWith({
      where: { id: ['active-stale'] },
      transaction: expect.any(Object),
    });
  });

  it('skips stale deletion when pagination is truncated', async () => {
    jest
      .spyOn(
        service as CertificatesService & {
          fetchAllCertificatesFromServer: () => Promise<{
            items: ManagedCertificate[];
            truncated: boolean;
          }>;
        },
        'fetchAllCertificatesFromServer',
      )
      .mockResolvedValue({ items: [sample], truncated: true });
    upsert.mockResolvedValue([{}]);
    findAll.mockResolvedValue([{ id: 'would-be-stale', store: 'MY', thumbprintSha1: 'ff00' }]);

    const result = await service.syncFromServer({ force: true, strict: true });

    expect(result.synced).toBe(1);
    expect(destroy).not.toHaveBeenCalled();
  });

  it('skips stale deletion when any fetched certificate metadata is invalid', async () => {
    listCertificates.mockResolvedValue({
      items: [
        { ...sample, thumbprintSha1: 'AA11' },
        { ...sample, thumbprintSha1: 'not-hex!' },
      ],
      nextCursor: null,
    });
    upsert.mockResolvedValue([{}]);
    findAll.mockResolvedValue([{ id: 'would-be-stale', store: 'MY', thumbprintSha1: 'ff00' }]);

    const result = await service.syncFromServer({ force: true, strict: true });

    expect(result.synced).toBe(1);
    expect(destroy).not.toHaveBeenCalled();
  });

  it('deduplicates concurrent sync calls', async () => {
    let resolveList!: (value: { items: ManagedCertificate[]; nextCursor: null }) => void;
    const pendingList = new Promise<{ items: ManagedCertificate[]; nextCursor: null }>(
      (resolve) => {
        resolveList = resolve;
      },
    );
    listCertificates.mockReturnValueOnce(pendingList);
    upsert.mockResolvedValue([{}]);
    findAll.mockResolvedValue([]);

    const first = service.syncFromServer({ force: true, strict: true });
    const second = service.syncFromServer({ force: true, strict: true });
    resolveList({ items: [sample], nextCursor: null });

    const [a, b] = await Promise.all([first, second]);
    expect(a).toEqual(b);
    expect(listCertificates).toHaveBeenCalledTimes(1);
  });

  it('returns skipped when the server is not configured', async () => {
    listCertificates.mockRejectedValue(new ServerNotConfiguredException());

    const result = await service.syncFromServer({ force: true, strict: false });
    expect(result).toEqual({ synced: 0, removed: 0, skipped: true });
    expect(upsert).not.toHaveBeenCalled();
  });

  it('propagates configuration errors on strict sync', async () => {
    listCertificates.mockRejectedValue(new ServerNotConfiguredException());
    await expect(service.syncFromServer({ force: true, strict: true })).rejects.toBeInstanceOf(
      ServerNotConfiguredException,
    );
  });

  it('propagates upstream errors on strict sync', async () => {
    listCertificates.mockRejectedValue(new BadGatewayException('upstream'));
    await expect(service.syncFromServer({ force: true, strict: true })).rejects.toBeInstanceOf(
      BadGatewayException,
    );
  });

  it('still lists cached rows when background sync hits a transient server error', async () => {
    listCertificates.mockRejectedValue(new GatewayTimeoutException());
    findAll.mockResolvedValue([]);

    await expect(service.list(10, null, null, null)).resolves.toEqual({
      items: [],
      nextCursor: null,
    });
    expect(findAll).toHaveBeenCalled();
  });

  it('aborts sync when the server repeats a pagination cursor', async () => {
    listCertificates
      .mockResolvedValueOnce({ items: [sample], nextCursor: 'loop' })
      .mockResolvedValueOnce({ items: [], nextCursor: 'loop' });

    await expect(service.syncFromServer({ force: true, strict: true })).rejects.toBeInstanceOf(
      BadGatewayException,
    );
    expect(upsert).not.toHaveBeenCalled();
  });

  it('writes a failed import journal row and rethrows upstream errors', async () => {
    importCertificate.mockRejectedValue(new BadGatewayException('upstream'));

    await expect(
      service.importCertificate(actor, { store: 'ROOT', derBase64: 'AQID' }),
    ).rejects.toThrow(BadGatewayException);

    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'certificate.import.failed' }),
      expect.any(Object),
    );
    expect(upsert).not.toHaveBeenCalled();
  });
});

describe('toManaged', () => {
  const base = {
    store: 'MY' as const,
    subject: 'CN=Test',
    issuer: 'CN=CA',
    serial: '01',
    thumbprintSha1: 'aa11',
    thumbprintSha256: 'bb22',
    signatureAlgorithmOid: '1.2.3',
    notBefore: new Date('2025-01-01T00:00:00.000Z'),
    notAfter: new Date('2026-02-01T00:00:00.000Z'),
    keyUsage: ['digitalSignature'],
    hasPrivateKey: true,
    revokedAt: null as Date | null,
  };

  it('exposes revoked status and revokedAt', () => {
    const revokedAt = new Date('2026-01-15T08:00:00.000Z');
    const result = toManaged({ ...base, revokedAt });
    expect(result.status).toBe('revoked');
    expect(result.revokedAt).toBe(revokedAt.toISOString());
  });
});
