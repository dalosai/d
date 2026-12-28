import { BadGatewayException, GatewayTimeoutException, Injectable, Logger } from '@nestjs/common';
import {
  CERT_STORES,
  type CertStore,
  type CertStorePage,
  type ManagedCertificate,
  type ServerManagement,
} from '@cryptoarm/contracts';
import { z } from 'zod';
import { AppConfigService } from '../config/app-config.service';
import { ServerNotConfiguredException } from './server-not-configured.error';
import { managedCertificateSchema } from './managed-certificate.schema';

const certStorePageSchema = z.object({
  items: z.array(managedCertificateSchema),
  nextCursor: z.string().nullable(),
});

const exportBodySchema = z.object({
  derBase64: z.string().min(1),
});

const appliedRevisionSchema = z.object({
  revision: z.number().int().nonnegative().nullable(),
});

@Injectable()
export class HttpServerManagementClient implements ServerManagement {
  private readonly logger = new Logger(HttpServerManagementClient.name);

  constructor(private readonly config: AppConfigService) {}

  async pullAppliedRevision(): Promise<number | null> {
    const body = await this.requestJson('GET', '/api/management/applied-revision');
    const parsed = appliedRevisionSchema.safeParse(body);
    if (!parsed.success) {
      this.logger.warn('Unexpected applied-revision response shape from КриптоАРМ Server');
      return null;
    }
    return parsed.data.revision;
  }

  async listCertificates(query: {
    store?: CertStore;
    q?: string;
    cursor: string | null;
    limit: number;
  }): Promise<CertStorePage> {
    const params = new URLSearchParams();
    params.set('limit', String(query.limit));
    if (query.store) {
      params.set('store', query.store);
    }
    if (query.q) {
      params.set('q', query.q);
    }
    if (query.cursor) {
      params.set('cursor', query.cursor);
    }
    const body = await this.requestJson('GET', `/api/management/certificates?${params}`);
    const parsed = certStorePageSchema.safeParse(body);
    if (!parsed.success) {
      this.logger.warn('Unexpected certificate list response from КриптоАРМ Server');
      throw new BadGatewayException('Invalid certificate list response from КриптоАРМ Server');
    }
    return {
      items: parsed.data.items.map(normalizeThumbprints),
      nextCursor: parsed.data.nextCursor,
    };
  }

  async importCertificate(input: {
    store: CertStore;
    derBase64: string;
    password?: string;
  }): Promise<ManagedCertificate> {
    if (!CERT_STORES.includes(input.store)) {
      throw new Error('Invalid certificate store');
    }
    const body = await this.requestJson(
      'POST',
      '/api/management/certificates',
      {
        store: input.store,
        derBase64: input.derBase64,
        ...(input.password !== undefined ? { password: input.password } : {}),
      },
      [200],
      { omitErrorBodyFromLogs: true },
    );
    const parsed = managedCertificateSchema.safeParse(body);
    if (!parsed.success) {
      this.logger.warn(
        'Unexpected import certificate response shape from КриптоАРМ Server (POST /api/management/certificates)',
      );
      throw new BadGatewayException('Invalid certificate response from КриптоАРМ Server');
    }
    return normalizeThumbprints(parsed.data);
  }

  async exportCertificate(
    store: CertStore,
    thumbprintSha1: string,
  ): Promise<{ derBase64: string }> {
    const thumb = encodeThumbprint(thumbprintSha1);
    const body = await this.requestJson(
      'GET',
      `/api/management/certificates/${store}/${thumb}/export`,
    );
    const parsed = exportBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new BadGatewayException('Invalid export response from КриптоАРМ Server');
    }
    return parsed.data;
  }

  async deleteCertificate(store: CertStore, thumbprintSha1: string): Promise<void> {
    const thumb = encodeThumbprint(thumbprintSha1);
    await this.requestJson(
      'DELETE',
      `/api/management/certificates/${store}/${thumb}`,
      undefined,
      [204, 200],
    );
  }

  private requireBaseUrl(): string {
    const url = this.config.env.CRYPTOARM_SERVER_URL;
    if (!url) {
      throw new ServerNotConfiguredException();
    }
    return url.replace(/\/$/, '');
  }

  private authHeaders(): Record<string, string> {
    const token = this.config.env.MANAGEMENT_TOKEN;
    if (!token) {
      throw new ServerNotConfiguredException();
    }
    return { authorization: `Bearer ${token}` };
  }

  private async requestJson(
    method: string,
    path: string,
    jsonBody?: Record<string, unknown>,
    okStatuses: number[] = [200],
    options?: { omitErrorBodyFromLogs?: boolean },
  ): Promise<unknown> {
    const base = this.requireBaseUrl();
    const url = `${base}${path}`;
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          accept: 'application/json',
          ...this.authHeaders(),
          ...(jsonBody ? { 'content-type': 'application/json' } : {}),
        },
        body: jsonBody ? JSON.stringify(jsonBody) : undefined,
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      this.logger.warn(
        `КриптоАРМ Server request failed (${method} ${path}): ${error instanceof Error ? error.message : 'network error'}`,
      );
      throw new GatewayTimeoutException('КриптоАРМ Server is unreachable');
    }

    if (!okStatuses.includes(response.status)) {
      if (!options?.omitErrorBodyFromLogs) {
        const snippet = await response.text().catch(() => '');
        this.logger.warn(
          `КриптоАРМ Server returned ${response.status} for ${method} ${path}${snippet ? `: ${snippet.slice(0, 200)}` : ''}`,
        );
      } else {
        this.logger.warn(`КриптоАРМ Server returned ${response.status} for ${method} ${path}`);
      }
      throw new BadGatewayException(`КриптоАРМ Server responded with ${response.status}`);
    }

    if (response.status === 204) {
      return null;
    }
    const text = await response.text();
    if (!text) {
      return null;
    }
    try {
      return JSON.parse(text) as unknown;
    } catch {
      this.logger.warn(`Invalid JSON from КриптоАРМ Server (${method} ${path})`);
      throw new BadGatewayException('Invalid JSON from КриптоАРМ Server');
    }
  }
}

function encodeThumbprint(thumbprintSha1: string): string {
  return encodeURIComponent(thumbprintSha1.toLowerCase());
}

function normalizeThumbprints(cert: z.infer<typeof managedCertificateSchema>): ManagedCertificate {
  return {
    ...cert,
    thumbprintSha1: cert.thumbprintSha1.toLowerCase(),
    thumbprintSha256: cert.thumbprintSha256.toLowerCase(),
    keyUsage: [...cert.keyUsage],
  };
}
