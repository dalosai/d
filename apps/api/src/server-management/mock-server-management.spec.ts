import { MockServerManagement } from './mock-server-management';

describe('MockServerManagement', () => {
  it('imports into ROOT and MY and lists stored certificates', async () => {
    const server = new MockServerManagement();
    const der = Buffer.from('root-cert-bytes').toString('base64');
    const root = await server.importCertificate({ store: 'ROOT', derBase64: der });
    const userDer = Buffer.from('user-pfx-bytes').toString('base64');
    const my = await server.importCertificate({
      store: 'MY',
      derBase64: userDer,
      password: 'secret-pfx',
    });

    expect(root.store).toBe('ROOT');
    expect(my.store).toBe('MY');
    expect(my.hasPrivateKey).toBe(true);

    const page = await server.listCertificates({ cursor: null, limit: 10 });
    expect(page.items).toHaveLength(2);
  });

  it('exports and deletes by store and thumbprint', async () => {
    const server = new MockServerManagement();
    const cert = await server.importCertificate({
      store: 'CA',
      derBase64: Buffer.from('ca-cert').toString('base64'),
    });
    const exported = await server.exportCertificate(cert.store, cert.thumbprintSha1);
    expect(exported.derBase64).toBeTruthy();
    await server.deleteCertificate(cert.store, cert.thumbprintSha1);
    const page = await server.listCertificates({ cursor: null, limit: 10 });
    expect(page.items).toHaveLength(0);
  });
});
