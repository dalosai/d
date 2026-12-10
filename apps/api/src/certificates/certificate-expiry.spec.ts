import { CERTIFICATE_EXPIRY_WARNING_DAYS, isCertificateExpiring } from './certificate-expiry';

describe('isCertificateExpiring', () => {
  const now = new Date('2026-01-01T12:00:00.000Z');

  it('is true when notAfter is within the default warning window', () => {
    const notAfter = new Date(now.getTime() + 20 * 86_400_000);
    expect(isCertificateExpiring(notAfter, now)).toBe(true);
  });

  it('is false when notAfter is beyond the warning window', () => {
    const notAfter = new Date(now.getTime() + (CERTIFICATE_EXPIRY_WARNING_DAYS + 5) * 86_400_000);
    expect(isCertificateExpiring(notAfter, now)).toBe(false);
  });

  it('is false when the certificate is already expired', () => {
    expect(isCertificateExpiring('2025-12-01T00:00:00.000Z', now)).toBe(false);
  });
});
