import { createHash } from 'node:crypto';
import {
  decodedCertificateImportByteLength,
  normalizeCertificateImportDerBase64,
} from '@cryptoarm/contracts';

export function certificateImportThumbprintSha1FromDerBase64(derBase64: string): string | null {
  const compact = normalizeCertificateImportDerBase64(derBase64);
  if (decodedCertificateImportByteLength(compact) === null) {
    return null;
  }
  const der = Buffer.from(compact, 'base64');
  return createHash('sha1').update(der).digest('hex');
}
