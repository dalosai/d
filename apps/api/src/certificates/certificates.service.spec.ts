import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import type { ManagedCertificate } from '@cryptoarm/contracts';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { CertificatesService } from './certificates.service';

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
  const create = jest.fn();
  const findOne = jest.fn();
  const findAll = jest.fn();

  beforeEach(async () => {
    create.mockReset();
    findOne.mockReset();
    findAll.mockReset();

    const moduleRef = await Test.createTestingModule({
      providers: [
        CertificatesService,
        {
          provide: getModelToken(CertificateMetadata),
          useValue: { create, findOne, findAll },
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
    findOne.mockResolvedValue(null);
    create.mockResolvedValue(row);

    const result = await service.upsertFromManaged(sample);

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({ thumbprintSha1: 'aa11', thumbprintSha256: 'bb22' }),
    );
    expect(result.subject).toBe('CN=Alice');
    expect(result.thumbprintSha1).toBe('aa11');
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
});
