import {
  CERTIFICATE_EXPIRY_WARNING_DAYS,
  isCertificateExpiring,
  resolveCertificateStatus,
} from './certificate-expiry';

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

describe('resolveCertificateStatus', () => {
  const now = new Date('2026-01-01T12:00:00.000Z');

  it('returns revoked when revokedAt is set', () => {
    expect(
      resolveCertificateStatus({
        notAfter: new Date('2027-01-01T00:00:00.000Z'),
        revokedAt: new Date('2026-01-02T00:00:00.000Z'),
        now,
      }),
    ).toBe('revoked');
  });

  it('returns expired when notAfter is in the past', () => {
    expect(
      resolveCertificateStatus({
        notAfter: new Date('2025-12-01T00:00:00.000Z'),
        revokedAt: null,
        now,
      }),
    ).toBe('expired');
  });

  it('returns expiring inside the warning window', () => {
    expect(
      resolveCertificateStatus({
        notAfter: new Date(now.getTime() + 10 * 86_400_000),
        revokedAt: null,
        now,
      }),
    ).toBe('expiring');
  });

  it('returns valid beyond the warning window', () => {
    expect(
      resolveCertificateStatus({
        notAfter: new Date(now.getTime() + (CERTIFICATE_EXPIRY_WARNING_DAYS + 10) * 86_400_000),
        revokedAt: null,
        now,
      }),
    ).toBe('valid');
  });
});
