import { getModelToken } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Test } from '@nestjs/testing';
import type { ManagedCertificate } from '@cryptoarm/contracts';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { CertificatesService, escapeLikePattern } from './certificates.service';

const sample: ManagedCertificate = {
  store: 'MY',
  subject: 'CN=Alice',
  issuer: 'CN=Test CA',
  serial: '01AB',
  thumbprintSha1: 'AA11',
  thumbprintSha256: 'BB22',
  signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
  notBefore: '2025-01-01T00:00:00.000Z',
  notAfter: '2027-01-01T00:00:00.000Z',
  keyUsage: ['digitalSignature'],
  hasPrivateKey: true,
};

describe('CertificatesService', () => {
  let service: CertificatesService;
  const upsert = jest.fn();
  const findAll = jest.fn();

  beforeEach(async () => {
    upsert.mockReset();
    findAll.mockReset();

    const moduleRef = await Test.createTestingModule({
      providers: [
        CertificatesService,
        {
          provide: getModelToken(CertificateMetadata),
          useValue: { upsert, findAll },
        },
      ],
    }).compile();

    service = moduleRef.get(CertificatesService);
  });

  it('upserts metadata from a management module certificate', async () => {
    const row = {
      ...sample,
      thumbprintSha1: 'aa11',
      thumbprintSha256: 'bb22',
      notBefore: new Date(sample.notBefore),
      notAfter: new Date(sample.notAfter),
    };
    upsert.mockResolvedValue([row]);

    const result = await service.upsertFromManaged(sample);

    expect(upsert).toHaveBeenCalledWith(
      expect.objectContaining({ thumbprintSha1: 'aa11', thumbprintSha256: 'bb22' }),
      { conflictFields: ['store', 'thumbprint_sha1'] },
    );
    expect(result.subject).toBe('CN=Alice');
    expect(result.thumbprintSha1).toBe('aa11');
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
});
