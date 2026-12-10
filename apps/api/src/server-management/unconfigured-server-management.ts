import type { ServerManagement } from '@cryptoarm/contracts';
import { ServerNotConfiguredException } from './server-not-configured.error';

/** Thrown before any outbound call when `CRYPTOARM_SERVER_URL` is unset. */
export class UnconfiguredServerManagement implements ServerManagement {
  pullAppliedRevision(): Promise<number | null> {
    return rejectNotConfigured();
  }

  listCertificates(): Promise<never> {
    return rejectNotConfigured();
  }

  importCertificate(): Promise<never> {
    return rejectNotConfigured();
  }

  exportCertificate(): Promise<never> {
    return rejectNotConfigured();
  }

  deleteCertificate(): Promise<never> {
    return rejectNotConfigured();
  }
}

function rejectNotConfigured(): Promise<never> {
  return Promise.reject(new ServerNotConfiguredException());
}
