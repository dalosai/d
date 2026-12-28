import { BadGatewayException, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppConfigService } from '../config/app-config.service';
import { HttpServerManagementClient } from './http-server-management.client';
import { SERVER_NOT_CONFIGURED_MESSAGE } from './server-not-configured.error';

describe('HttpServerManagementClient', () => {
  const fetchMock = jest.fn();
  let client: HttpServerManagementClient;
  let warnSpy: jest.SpyInstance;

  beforeEach(async () => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
    warnSpy = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);

    const moduleRef = await Test.createTestingModule({
      providers: [
        HttpServerManagementClient,
        {
          provide: AppConfigService,
          useValue: {
            env: {
              CRYPTOARM_SERVER_URL: 'http://cryptoarm.test:3037',
              MANAGEMENT_TOKEN: 'test-management-token-16',
            },
          },
        },
      ],
    }).compile();

    client = moduleRef.get(HttpServerManagementClient);
  });

  afterEach(() => {
    warnSpy.mockRestore();
  });

  it('rejects calls when the server URL is not configured', async () => {
    const bare = new HttpServerManagementClient({
      env: { CRYPTOARM_SERVER_URL: undefined, MANAGEMENT_TOKEN: 'test-management-token-16' },
    } as AppConfigService);

    await expect(bare.listCertificates({ cursor: null, limit: 10 })).rejects.toMatchObject({
      message: SERVER_NOT_CONFIGURED_MESSAGE,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the management token and never logs the PFX password', async () => {
    fetchMock.mockResolvedValue({
      status: 500,
      text: async () => 'upstream failure',
    });

    await expect(
      client.importCertificate({
        store: 'MY',
        derBase64: 'AQID',
        password: 'super-secret-pfx-password',
      }),
    ).rejects.toThrow(BadGatewayException);

    expect(warnSpy).toHaveBeenCalledWith(
      'КриптоАРМ Server returned 500 for POST /api/management/certificates',
    );

    expect(fetchMock).toHaveBeenCalledWith(
      'http://cryptoarm.test:3037/api/management/certificates',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          authorization: 'Bearer test-management-token-16',
        }),
        body: JSON.stringify({
          store: 'MY',
          derBase64: 'AQID',
          password: 'super-secret-pfx-password',
        }),
      }),
    );

    const logged = warnSpy.mock.calls.flat().join(' ');
    expect(logged).not.toContain('super-secret-pfx-password');
    expect(logged).not.toContain('upstream failure');
  });

  it('parses a certificate list response', async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      text: async () =>
        JSON.stringify({
          items: [
            {
              store: 'ROOT',
              subject: 'CN=Root',
              issuer: 'CN=Root',
              serial: '01',
              thumbprintSha1: 'ab'.repeat(20),
              thumbprintSha256: 'cd'.repeat(32),
              signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
              notBefore: '2025-01-01T00:00:00.000Z',
              notAfter: '2027-01-01T00:00:00.000Z',
              keyUsage: [],
              hasPrivateKey: false,
            },
          ],
          nextCursor: null,
        }),
    });

    const page = await client.listCertificates({ store: 'ROOT', cursor: null, limit: 5 });
    expect(page.items).toHaveLength(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'http://cryptoarm.test:3037/api/management/certificates?limit=5&store=ROOT',
    );
  });

  it('rejects a malformed certificate list payload', async () => {
    fetchMock.mockResolvedValue({
      status: 200,
      text: async () => JSON.stringify({ items: 'not-an-array', nextCursor: null }),
    });

    await expect(client.listCertificates({ cursor: null, limit: 5 })).rejects.toMatchObject({
      message: 'Invalid certificate list response from КриптоАРМ Server',
    });
  });
});
