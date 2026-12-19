/**
 * Limits and helpers for certificate/PFX import payloads (decoded DER bytes).
 */

/** Maximum decoded certificate or PFX container size accepted on import. */
export const MAX_CERTIFICATE_IMPORT_DER_BYTES = 64 * 1024;

/** Stable API error code when the import payload exceeds {@link MAX_CERTIFICATE_IMPORT_DER_BYTES}. */
export const CERTIFICATE_IMPORT_PAYLOAD_TOO_LARGE_CODE = 'certificate_import_payload_too_large';

const BASE64_RE = /^[A-Za-z0-9+/]+(?:={0,2})?$/;

/** Returns decoded byte length from standard base64, or `null` when the string is not valid base64. */
export function decodedCertificateImportByteLength(derBase64: string): number | null {
  if (typeof derBase64 !== 'string' || derBase64.length === 0 || !BASE64_RE.test(derBase64)) {
    return null;
  }
  const padding = derBase64.endsWith('==') ? 2 : derBase64.endsWith('=') ? 1 : 0;
  return Math.floor((derBase64.length * 3) / 4) - padding;
}

export function certificateImportPayloadTooLarge(byteLength: number): boolean {
  return byteLength > MAX_CERTIFICATE_IMPORT_DER_BYTES;
}
