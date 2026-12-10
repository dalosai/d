import { createHash } from 'node:crypto';
import {
  CERT_STORES,
  type CertStore,
  type CertStorePage,
  type ManagedCertificate,
  type ServerManagement,
} from '@cryptoarm/contracts';

type StoreKey = `${CertStore}:${string}`;

/**
 * In-memory {@link ServerManagement} for unit tests and `NODE_ENV=test`.
 * Supports import into ROOT, CA, and MY (operator flows require ROOT and MY).
 */
export class MockServerManagement implements ServerManagement {
  private appliedRevision: number | null = null;
  private readonly byKey = new Map<StoreKey, ManagedCertificate>();

  setAppliedRevision(revision: number | null): void {
    this.appliedRevision = revision;
  }

  reset(): void {
    this.appliedRevision = null;
    this.byKey.clear();
  }

  async pullAppliedRevision(): Promise<number | null> {
    return this.appliedRevision;
  }

  async listCertificates(query: {
    store?: CertStore;
    q?: string;
    cursor: string | null;
    limit: number;
  }): Promise<CertStorePage> {
    let items = [...this.byKey.values()];
    if (query.store) {
      items = items.filter((item) => item.store === query.store);
    }
    if (query.q) {
      const needle = query.q.toLowerCase();
      items = items.filter(
        (item) =>
          item.subject.toLowerCase().includes(needle) ||
          item.serial.toLowerCase().includes(needle) ||
          item.thumbprintSha1.includes(needle) ||
          item.thumbprintSha256.includes(needle),
      );
    }
    items.sort((a, b) => a.thumbprintSha1.localeCompare(b.thumbprintSha1));
    const start = query.cursor
      ? items.findIndex((item) => item.thumbprintSha1 === query.cursor) + 1
      : 0;
    const slice = items.slice(Math.max(0, start), Math.max(0, start) + query.limit);
    const last = slice[slice.length - 1];
    const nextCursor = start + query.limit < items.length && last ? last.thumbprintSha1 : null;
    return { items: slice, nextCursor };
  }

  async importCertificate(input: {
    store: CertStore;
    derBase64: string;
    password?: string;
  }): Promise<ManagedCertificate> {
    if (!CERT_STORES.includes(input.store)) {
      throw new Error('Invalid certificate store');
    }
    const der = Buffer.from(input.derBase64, 'base64');
    if (der.length === 0) {
      throw new Error('Invalid certificate payload');
    }
    const thumbprintSha1 = createHash('sha1').update(der).digest('hex');
    const thumbprintSha256 = createHash('sha256').update(der).digest('hex');
    const hasPrivateKey = input.password !== undefined && input.password.length > 0;
    const cert: ManagedCertificate = {
      store: input.store,
      subject: `CN=mock-${input.store}-${thumbprintSha1.slice(0, 8)}`,
      issuer: 'CN=Mock CA',
      serial: thumbprintSha1.slice(0, 16).toUpperCase(),
      thumbprintSha1,
      thumbprintSha256,
      signatureAlgorithmOid: '1.2.643.7.1.1.1.1',
      notBefore: '2025-01-01T00:00:00.000Z',
      notAfter: '2027-01-01T00:00:00.000Z',
      keyUsage: hasPrivateKey ? ['digitalSignature'] : [],
      hasPrivateKey,
    };
    this.byKey.set(storeKey(cert.store, cert.thumbprintSha1), cert);
    return { ...cert, keyUsage: [...cert.keyUsage] };
  }

  async exportCertificate(
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<{ derBase64: string }> {
    const cert = this.byKey.get(storeKey(store, thumbprintSha1.toLowerCase()));
    if (!cert) {
      throw new Error('Certificate not found');
    }
    return { derBase64: Buffer.from(cert.thumbprintSha1, 'hex').toString('base64') };
  }

  async deleteCertificate(store: CertStore, thumbprintSha1: string): Promise<void> {
    this.byKey.delete(storeKey(store, thumbprintSha1.toLowerCase()));
  }
}

function storeKey(store: CertStore, thumbprintSha1: string): StoreKey {
  return `${store}:${thumbprintSha1.toLowerCase()}`;
}
