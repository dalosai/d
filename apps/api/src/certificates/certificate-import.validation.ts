import { BadRequestException } from '@nestjs/common';
import {
  CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
  certificateImportPayloadTooLarge,
  decodedCertificateImportByteLength,
} from '@cryptoarm/contracts';

export function assertCertificateImportDerBase64WithinLimit(derBase64: string): void {
  const byteLength = decodedCertificateImportByteLength(derBase64);
  if (byteLength === null) {
    throw new BadRequestException('Invalid certificate payload encoding');
  }
  if (certificateImportPayloadTooLarge(byteLength)) {
    throw new BadRequestException({
      code: CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE,
      message: 'Certificate import payload is too large',
    });
  }
}
