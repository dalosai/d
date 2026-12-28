import type { CertStore, StoredCertificate } from '@cryptoarm/contracts';
import { apiSend } from './client';

type CertCall = { token?: string | null; signal?: AbortSignal };

export interface CertificateImportBody {
  store: CertStore;
  derBase64: string;
  password?: string;
}

function certPath(store: CertStore, thumbprintSha1: string): string {
  return `/api/certificates/${encodeURIComponent(store)}/${encodeURIComponent(thumbprintSha1)}`;
}

export const certificatesApi = {
  get: (store: CertStore, thumbprintSha1: string, { token, signal }: CertCall = {}) =>
    apiSend<StoredCertificate>(certPath(store, thumbprintSha1), { token, signal }),

  import: (body: CertificateImportBody, { token, signal }: CertCall = {}) =>
    apiSend<StoredCertificate>('/api/certificates/import', {
      method: 'POST',
      body,
      token,
      signal,
    }),

  sync: ({ token, signal }: CertCall = {}) =>
    apiSend<{ synced: number; removed: number }>('/api/certificates/sync', {
      method: 'POST',
      token,
      signal,
    }),

  export: (store: CertStore, thumbprintSha1: string, { token, signal }: CertCall = {}) =>
    apiSend<{ derBase64: string }>(`${certPath(store, thumbprintSha1)}/export`, { token, signal }),

  remove: (store: CertStore, thumbprintSha1: string, { token, signal }: CertCall = {}) =>
    apiSend<{ ok: true }>(certPath(store, thumbprintSha1), {
      method: 'DELETE',
      token,
      signal,
    }),

  revoke: (store: CertStore, thumbprintSha1: string, { token, signal }: CertCall = {}) =>
    apiSend<{ ok: true }>(`${certPath(store, thumbprintSha1)}/revoke`, {
      method: 'POST',
      token,
      signal,
    }),
};

export function readFileAsDerBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.onload = () => {
      const buffer = reader.result;
      if (!(buffer instanceof ArrayBuffer)) {
        reject(new Error('read failed'));
        return;
      }
      const bytes = new Uint8Array(buffer);
      let binary = '';
      for (let index = 0; index < bytes.length; index += 1) {
        binary += String.fromCharCode(bytes[index]!);
      }
      resolve(btoa(binary));
    };
    reader.readAsArrayBuffer(file);
  });
}

export function downloadDerBase64(derBase64: string, filename: string): void {
  const binary = atob(derBase64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  const blob = new Blob([bytes], { type: 'application/pkix-cert' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}
