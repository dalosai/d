import type { CertificateStatus } from '@cryptoarm/contracts';

/** Default warning window before certificate expiry; will move to settings later. */
export const CERTIFICATE_EXPIRY_WARNING_DAYS = 30;

const MS_PER_DAY = 86_400_000;

/**
 * True when the certificate is still valid but notAfter falls within the warning window.
 */
export function isCertificateExpiring(
  notAfter: Date | string,
  now: Date = new Date(),
  warningDays = CERTIFICATE_EXPIRY_WARNING_DAYS,
): boolean {
  const end = notAfter instanceof Date ? notAfter : new Date(notAfter);
  if (Number.isNaN(end.getTime()) || end.getTime() <= now.getTime()) {
    return false;
  }
  const windowEnd = now.getTime() + warningDays * MS_PER_DAY;
  return end.getTime() <= windowEnd;
}

export function resolveCertificateStatus(input: {
  notAfter: Date;
  revokedAt: Date | null;
  now?: Date;
  warningDays?: number;
}): CertificateStatus {
  if (input.revokedAt) {
    return 'revoked';
  }
  const now = input.now ?? new Date();
  const end = input.notAfter;
  if (end.getTime() <= now.getTime()) {
    return 'expired';
  }
  if (isCertificateExpiring(end, now, input.warningDays ?? CERTIFICATE_EXPIRY_WARNING_DAYS)) {
    return 'expiring';
  }
  return 'valid';
}
