import { BadRequestException } from '@nestjs/common';
import {
  CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
  MAX_CERTIFICATE_IMPORT_DER_BYTES,
} from '@cryptoarm/contracts';
import { assertCertificateImportDerBase64WithinLimit } from './certificate-import.validation';

describe('assertCertificateImportDerBase64WithinLimit', () => {
  it('accepts payload at the limit', () => {
    const der = Buffer.alloc(MAX_CERTIFICATE_IMPORT_DER_BYTES, 1);
    expect(() => assertCertificateImportDerBase64WithinLimit(der.toString('base64'))).not.toThrow();
  });

  it('rejects oversized payload with a stable code', () => {
    const der = Buffer.alloc(MAX_CERTIFICATE_IMPORT_DER_BYTES + 1, 2);
    try {
      assertCertificateImportDerBase64WithinLimit(der.toString('base64'));
      throw new Error('expected rejection');
    } catch (error) {
      expect(error).toBeInstanceOf(BadRequestException);
      expect((error as BadRequestException).getResponse()).toEqual({
        code: CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
        message: 'Certificate import payload is too large',
      });
    }
  });

  it('rejects invalid base64', () => {
    expect(() => assertCertificateImportDerBase64WithinLimit('not!!!base64')).toThrow(
      BadRequestException,
    );
  });

  it('ignores whitespace in base64 payloads', () => {
    const der = Buffer.from('wrapped-base64');
    const wrapped = `${der.toString('base64').slice(0, 4)}\n${der.toString('base64').slice(4)}`;
    expect(() => assertCertificateImportDerBase64WithinLimit(wrapped)).not.toThrow();
  });
});
