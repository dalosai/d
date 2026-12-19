import { createHash } from 'node:crypto';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AppConfigService } from '../config/app-config.service';
import type { AuthService } from './auth.service';
import type { OidcClient, OidcDiscovery } from './oidc.client';
import type { Request } from 'express';
import { OidcService } from './oidc.service';

const httpRequest = {
  headers: { 'user-agent': 'OidcSpec/1.0', 'x-forwarded-for': '203.0.113.44' },
  ip: '127.0.0.1',
  socket: { remoteAddress: '127.0.0.1' },
} as Request;

const discovery: OidcDiscovery = {
  issuer: 'https://id.example',
  authorization_endpoint: 'https://id.example/custom-authorize',
  token_endpoint: 'https://id.example/custom-token',
  jwks_uri: 'https://id.example/custom-jwks',
};

describe('OidcService', () => {
  const client = {
    discover: jest.fn(async () => discovery),
    exchangeCode: jest.fn(async () => 'signed-id-token'),
    verifyIdToken: jest.fn(),
  };
  const auth = {
    loginWithOidcIdentity: jest.fn(async () => ({
      body: { accessToken: 'access', tokenType: 'Bearer' as const, expiresIn: 900 },
      refreshToken: 'refresh',
      refreshTokenId: 'refresh-id',
    })),
  };
  let signed: { verifier?: string; nonce?: string; state?: string } = {};
  const jwt = {
    signAsync: jest.fn(async (payload: { verifier: string; nonce: string; state: string }) => {
      signed = payload;
      return 'txn-token';
    }),
    verifyAsync: jest.fn(async () => signed),
  };

  const config = {
    env: {
      OIDC_DISCOVERY_URL: 'https://id.example/discovery',
      OIDC_CLIENT_ID: 'console',
      OIDC_CLIENT_SECRET: 'secret',
      OIDC_REDIRECT_URI: 'http://localhost:5173/auth/oidc/callback',
      OIDC_SCOPES: 'openid profile email',
      OIDC_ISSUER: 'https://id.example',
      OIDC_ROLE_CLAIM: 'permissions',
      OIDC_ADMIN_VALUES: 'system-admin',
      OIDC_OPERATOR_VALUES: 'operator',
      OIDC_DEFAULT_ROLE: undefined,
      OIDC_AUTO_CREATE: true,
    },
  } as AppConfigService;

  const service = new OidcService(
    client as unknown as OidcClient,
    auth as unknown as AuthService,
    jwt as unknown as JwtService,
    config,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    signed = { purpose: 'oidc', state: 'st', verifier: 'ver', nonce: 'no' } as typeof signed;
    client.discover.mockResolvedValue(discovery);
  });

  it('redirects to the discovery authorization endpoint with S256 PKCE', async () => {
    const begun = await service.begin();
    const url = new URL(begun.redirectUrl);
    expect(`${url.origin}${url.pathname}`).toBe(discovery.authorization_endpoint);
    expect(url.pathname).not.toBe('/oidc/auth');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('client_id')).toBe('console');
    expect(url.searchParams.get('redirect_uri')).toBe('http://localhost:5173/auth/oidc/callback');
    expect(url.searchParams.get('code_challenge')).toBe(
      createHash('sha256')
        .update(signed.verifier ?? '')
        .digest('base64url'),
    );
    expect(begun.transactionToken).toBe('txn-token');
  });

  it('gives ADMIN when both role values match and does not sign in an unknown claim', async () => {
    signed = { purpose: 'oidc', state: 'st', verifier: 'ver', nonce: 'no' } as typeof signed;
    client.verifyIdToken.mockResolvedValue({
      iss: 'https://id.example',
      sub: 'user-sub',
      email: 'Person@Example.com',
      nonce: 'no',
      permissions: ['operator', 'System-Admin'],
    });
    const session = await service.complete('code', 'st', 'txn-token', httpRequest);
    expect(session.body.accessToken).toBe('access');
    expect(auth.loginWithOidcIdentity).toHaveBeenCalledWith(
      {
        subject: 'user-sub',
        email: 'Person@Example.com',
        role: 'ADMIN',
      },
      { ip: '203.0.113.44', userAgent: 'OidcSpec/1.0' },
    );
    expect(client.exchangeCode).toHaveBeenCalledWith(
      expect.objectContaining({ tokenEndpoint: discovery.token_endpoint, codeVerifier: 'ver' }),
    );

    auth.loginWithOidcIdentity.mockClear();
    client.verifyIdToken.mockResolvedValue({
      iss: 'https://id.example',
      sub: 'user-sub',
      email: 'person@example.com',
      nonce: 'no',
      permissions: ['guest'],
    });
    await expect(service.complete('code', 'st', 'txn-token', httpRequest)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(auth.loginWithOidcIdentity).not.toHaveBeenCalled();
  });

  it('rejects a foreign issuer before creating a session', async () => {
    client.verifyIdToken.mockResolvedValue({
      iss: 'https://evil.example',
      sub: 'user-sub',
      email: 'person@example.com',
      nonce: 'no',
      permissions: ['system-admin'],
    });
    await expect(service.complete('code', 'st', 'txn-token', httpRequest)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(auth.loginWithOidcIdentity).not.toHaveBeenCalled();
  });
});
