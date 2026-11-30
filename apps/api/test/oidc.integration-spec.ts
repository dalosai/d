import { createHash } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import { exportJWK, generateKeyPair, type JWK, SignJWT, type KeyLike } from 'jose';
import request, { type Response } from 'supertest';
import { AppModule } from '../src/app.module';
import { OIDC_TXN_COOKIE } from '../src/auth/oidc-cookie';
import { REFRESH_COOKIE_NAME } from '../src/auth/refresh-cookie';
import { AppConfigService } from '../src/config/app-config.service';
import { configureApp } from '../src/configure-app';
import { createSequelize, runMigrations } from '../src/database/migrator';
import { User } from '../src/database/models/user.model';

interface IssuedCode {
  challenge: string;
  claims: Record<string, unknown>;
  issuer: string;
}

describe('OIDC login against a mock provider', () => {
  let app: INestApplication;
  let server: ReturnType<typeof createServer>;
  let base: string;
  let issuer: string;
  let privateKey: KeyLike;
  let jwk: JWK;
  const codes = new Map<string, IssuedCode>();
  const redirectUri = 'http://127.0.0.1:5173/auth/oidc/callback';

  beforeAll(async () => {
    const keys = await generateKeyPair('RS256');
    privateKey = keys.privateKey;
    jwk = await exportJWK(keys.publicKey);
    jwk.kid = 'test-key';
    jwk.alg = 'RS256';
    jwk.use = 'sig';

    server = createServer((req, res) => {
      void handle(req, res);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as AddressInfo).port;
    base = `http://127.0.0.1:${port}`;
    issuer = base;

    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      throw new Error('DATABASE_URL is required');
    }
    process.env.OIDC_DISCOVERY_URL = `${base}/discovery`;
    process.env.OIDC_CLIENT_ID = 'console';
    process.env.OIDC_CLIENT_SECRET = 'secret-value';
    process.env.OIDC_REDIRECT_URI = redirectUri;
    process.env.OIDC_ISSUER = issuer;
    process.env.OIDC_ROLE_CLAIM = 'permissions';
    process.env.OIDC_ADMIN_VALUES = 'system-admin';
    process.env.OIDC_OPERATOR_VALUES = 'operator';
    process.env.OIDC_DEFAULT_ROLE = '';
    process.env.OIDC_AUTO_CREATE = 'true';

    const setup = createSequelize(databaseUrl);
    await setup.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
    await setup.close();
    await runMigrations(databaseUrl);

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app, app.get(AppConfigService));
    const config = app.get(ConfigService);
    config.set('OIDC_DISCOVERY_URL', `${base}/discovery`);
    config.set('OIDC_CLIENT_ID', 'console');
    config.set('OIDC_CLIENT_SECRET', 'secret-value');
    config.set('OIDC_REDIRECT_URI', redirectUri);
    config.set('OIDC_ISSUER', issuer);
    config.set('OIDC_ROLE_CLAIM', 'permissions');
    config.set('OIDC_ADMIN_VALUES', 'system-admin');
    config.set('OIDC_OPERATOR_VALUES', 'operator');
    config.set('OIDC_AUTO_CREATE', 'true');
    await app.init();
  });

  afterAll(async () => {
    delete process.env.OIDC_DISCOVERY_URL;
    delete process.env.OIDC_CLIENT_ID;
    delete process.env.OIDC_CLIENT_SECRET;
    delete process.env.OIDC_REDIRECT_URI;
    delete process.env.OIDC_ISSUER;
    delete process.env.OIDC_ADMIN_VALUES;
    delete process.env.OIDC_OPERATOR_VALUES;
    delete process.env.OIDC_AUTO_CREATE;
    await app.close();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  });

  function http() {
    return request(app.getHttpServer());
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (req.url === '/discovery') {
      sendJson(res, 200, {
        issuer,
        authorization_endpoint: `${base}/custom-authorize`,
        token_endpoint: `${base}/custom-token`,
        jwks_uri: `${base}/custom-jwks`,
      });
      return;
    }
    if (req.url === '/custom-jwks') {
      sendJson(res, 200, { keys: [jwk] });
      return;
    }
    if (req.url === '/custom-token' && req.method === 'POST') {
      const params = new URLSearchParams(await readBody(req));
      const code = params.get('code') ?? '';
      const issued = codes.get(code);
      const verifier = params.get('code_verifier') ?? '';
      const challenge = createHash('sha256').update(verifier).digest('base64url');
      if (
        !issued ||
        challenge !== issued.challenge ||
        params.get('client_id') !== 'console' ||
        params.get('client_secret') !== 'secret-value' ||
        params.get('redirect_uri') !== redirectUri
      ) {
        sendJson(res, 400, { error: 'invalid_grant' });
        return;
      }
      codes.delete(code);
      const idToken = await new SignJWT(issued.claims)
        .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
        .setSubject(String(issued.claims.sub))
        .setIssuer(issued.issuer)
        .setAudience('console')
        .setIssuedAt()
        .setExpirationTime('5m')
        .sign(privateKey);
      sendJson(res, 200, { id_token: idToken, token_type: 'Bearer' });
      return;
    }
    sendJson(res, 404, { error: 'not_found' });
  }

  it('redirects to the discovered authorization endpoint', async () => {
    const response = await http().get('/api/auth/oidc/start').expect(302);
    const location = new URL(response.headers.location ?? '');
    expect(`${location.origin}${location.pathname}`).toBe(`${base}/custom-authorize`);
    expect(location.searchParams.get('code_challenge_method')).toBe('S256');
    expect(location.searchParams.get('response_type')).toBe('code');
    expect(cookieLines(response).some((line) => line.startsWith(`${OIDC_TXN_COOKIE}=`))).toBe(true);
  });

  it('creates a session for a matched claim and rejects a foreign issuer or an unknown role', async () => {
    const users = app.get<typeof User>(getModelToken(User));
    const both = await callback({
      sub: 'oidc-user',
      email: 'Person@Example.com',
      permissions: ['operator', 'System-Admin'],
    });
    expect(both.status).toBe(200);
    expect(both.body).toMatchObject({ tokenType: 'Bearer' });
    expect(cookieLines(both).some((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`))).toBe(true);
    const created = await users.findOne({ where: { externalSubject: 'oidc-user' } });
    expect(created?.role).toBe('ADMIN');
    expect(created?.email).toBe('person@example.com');
    expect(created?.passwordHash).toBeNull();
    await http()
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${both.body.accessToken}`)
      .expect(200)
      .expect({ id: created?.id, email: 'person@example.com', role: 'ADMIN' });

    const updated = await callback({
      sub: 'oidc-user',
      email: 'person@example.com',
      permissions: ['operator'],
    });
    expect(updated.status).toBe(200);
    expect(await users.count({ where: { externalSubject: 'oidc-user' } })).toBe(1);
    expect((await users.findOne({ where: { externalSubject: 'oidc-user' } }))?.role).toBe(
      'OPERATOR',
    );

    const foreign = await callback(
      { sub: 'evil-user', email: 'evil@example.com', permissions: ['system-admin'] },
      'https://evil.example',
    );
    expect(foreign.status).toBe(401);
    expect(cookieLines(foreign).some((line) => line.startsWith(`${REFRESH_COOKIE_NAME}=`))).toBe(
      false,
    );
    expect(await users.findOne({ where: { externalSubject: 'evil-user' } })).toBeNull();

    const unknown = await callback({
      sub: 'guest-user',
      email: 'guest@example.com',
      permissions: ['guest'],
    });
    expect(unknown.status).toBe(401);
    expect(await users.findOne({ where: { externalSubject: 'guest-user' } })).toBeNull();

    await http()
      .post('/api/auth/login')
      .send({ email: 'person@example.com', password: 'not-a-local-password' })
      .expect(401);
  });

  async function callback(
    claims: Record<string, unknown>,
    tokenIssuer = issuer,
  ): Promise<Response> {
    const start = await http().get('/api/auth/oidc/start').expect(302);
    const location = new URL(start.headers.location ?? '');
    const code = `code-${codes.size}-${Date.now()}`;
    codes.set(code, {
      challenge: location.searchParams.get('code_challenge') ?? '',
      claims: { ...claims, nonce: location.searchParams.get('nonce') },
      issuer: tokenIssuer,
    });
    return http()
      .get('/api/auth/oidc/callback')
      .query({ code, state: location.searchParams.get('state') })
      .set('Cookie', pair(start, OIDC_TXN_COOKIE));
  }
});

function pair(response: Response, name: string): string {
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
