import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { exportJWK, generateKeyPair, type JWK, SignJWT, type KeyLike } from 'jose';
import request, { type Response } from 'supertest';
import { OIDC_TXN_COOKIE } from '../../src/auth/oidc-cookie';

interface IssuedCode {
  challenge: string;
  claims: Record<string, unknown>;
  issuer: string;
}

export interface OidcMockOptions {
  redirectUri?: string;
  adminValues?: string;
  operatorValues?: string;
  defaultRole?: string;
}

export class OidcMockProvider {
  readonly redirectUri: string;
  base = '';
  issuer = '';
  discoveryUrl = '';

  private server!: Server;
  private privateKey!: KeyLike;
  private jwk!: JWK;
  private readonly codes = new Map<string, IssuedCode>();
  private readonly adminValues: string;
  private readonly operatorValues: string;
  private readonly defaultRole: string;

  constructor(options: OidcMockOptions = {}) {
    this.redirectUri = options.redirectUri ?? 'http://127.0.0.1:5173/auth/oidc/callback';
    this.adminValues = options.adminValues ?? 'system-admin';
    this.operatorValues = options.operatorValues ?? 'operator';
    this.defaultRole = options.defaultRole ?? '';
  }

  async listen(): Promise<void> {
    const keys = await generateKeyPair('RS256');
    this.privateKey = keys.privateKey;
    this.jwk = await exportJWK(keys.publicKey);
    this.jwk.kid = 'test-key';
    this.jwk.alg = 'RS256';
    this.jwk.use = 'sig';

    this.server = createServer((req, res) => {
      void this.handle(req, res);
    });
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    const port = (this.server.address() as AddressInfo).port;
    this.base = `http://127.0.0.1:${port}`;
    this.issuer = this.base;
    this.discoveryUrl = `${this.base}/discovery`;
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve, reject) =>
      this.server.close((error) => (error ? reject(error) : resolve())),
    );
  }

  applyProcessEnv(): void {
    process.env.OIDC_DISCOVERY_URL = this.discoveryUrl;
    process.env.OIDC_CLIENT_ID = 'console';
    process.env.OIDC_CLIENT_SECRET = 'secret-value';
    process.env.OIDC_REDIRECT_URI = this.redirectUri;
    process.env.OIDC_ISSUER = this.issuer;
    process.env.OIDC_ROLE_CLAIM = 'permissions';
    process.env.OIDC_ADMIN_VALUES = this.adminValues;
    process.env.OIDC_OPERATOR_VALUES = this.operatorValues;
    process.env.OIDC_DEFAULT_ROLE = this.defaultRole;
    process.env.OIDC_AUTO_CREATE = 'true';
  }

  clearProcessEnv(): void {
    delete process.env.OIDC_DISCOVERY_URL;
    delete process.env.OIDC_CLIENT_ID;
    delete process.env.OIDC_CLIENT_SECRET;
    delete process.env.OIDC_REDIRECT_URI;
    delete process.env.OIDC_ISSUER;
    delete process.env.OIDC_ADMIN_VALUES;
    delete process.env.OIDC_OPERATOR_VALUES;
    delete process.env.OIDC_DEFAULT_ROLE;
    delete process.env.OIDC_AUTO_CREATE;
  }

  applyNestConfig(app: INestApplication): void {
    const config = app.get(ConfigService);
    config.set('OIDC_DISCOVERY_URL', this.discoveryUrl);
    config.set('OIDC_CLIENT_ID', 'console');
    config.set('OIDC_CLIENT_SECRET', 'secret-value');
    config.set('OIDC_REDIRECT_URI', this.redirectUri);
    config.set('OIDC_ISSUER', this.issuer);
    config.set('OIDC_ROLE_CLAIM', 'permissions');
    config.set('OIDC_ADMIN_VALUES', this.adminValues);
    config.set('OIDC_OPERATOR_VALUES', this.operatorValues);
    config.set('OIDC_AUTO_CREATE', 'true');
  }

  http(app: INestApplication) {
    return request(app.getHttpServer());
  }

  async callback(
    app: INestApplication,
    claims: Record<string, unknown>,
    tokenIssuer = this.issuer,
  ): Promise<Response> {
    const agent = this.http(app);
    const start = await agent.get('/api/auth/oidc/start').expect(302);
    const location = new URL(start.headers.location ?? '');
    const code = `code-${this.codes.size}-${Date.now()}`;
    this.codes.set(code, {
      challenge: location.searchParams.get('code_challenge') ?? '',
      claims: { ...claims, nonce: location.searchParams.get('nonce') },
      issuer: tokenIssuer,
    });
    return agent
      .get('/api/auth/oidc/callback')
      .query({ code, state: location.searchParams.get('state') })
      .set('Cookie', cookiePair(start, OIDC_TXN_COOKIE));
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.url === '/discovery') {
      sendJson(res, 200, {
        issuer: this.issuer,
        authorization_endpoint: `${this.base}/custom-authorize`,
        token_endpoint: `${this.base}/custom-token`,
        jwks_uri: `${this.base}/custom-jwks`,
      });
      return;
    }
    if (req.url === '/custom-jwks') {
      sendJson(res, 200, { keys: [this.jwk] });
      return;
    }
    if (req.url === '/custom-token' && req.method === 'POST') {
      const params = new URLSearchParams(await readBody(req));
      const code = params.get('code') ?? '';
      const issued = this.codes.get(code);
      const verifier = params.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (
        !issued ||
        challenge !== issued.challenge ||
        params.get('client_id') !== 'console' ||
        params.get('client_secret') !== 'secret-value' ||
        params.get('redirect_uri') !== this.redirectUri
      ) {
        sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      this.codes.delete(code);
      const idToken = await new SignJWT(issued.claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setSubject(String(issued.claims.sub))
        .setIssuer(issued.issuer)
        .setAudience('console')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(this.privateKey);
      sendJson(res, 200, { id_token: idToken, token_type: 'Bearer' });
      return;
    }
    sendJson(res, 404, { error: 'not_found' });
  }
}

function cookiePair(response: Response, name: string): string {
  const found = cookieLines(response).find((line) => line.startsWith(`${name}=`));
  if (!found) {
    throw new Error(`missing cookie ${name}`);
  }
  return found.split(';')[0] ?? '';
}

function cookieLines(response: Response): string[] {
  const raw = response.headers['set-cookie'];
  return Array.isArray(raw) ? raw : raw ? [raw] : [];
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(payload);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
