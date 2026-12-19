import { createHash, randomBytes } from 'node:crypto';
import { Injectable, NotImplementedException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { resolveOidcRole, type Role } from '@cryptoarm/contracts';
import { z } from 'zod';
import { auditContextFromRequest } from '../audit/audit-request-context';
import { AppConfigService } from '../config/app-config.service';
import type { Request } from 'express';
import { splitList } from '../config/env';
import { AuthService, type IssuedSession } from './auth.service';
import { OidcClient } from './oidc.client';

interface OidcTransaction {
  purpose: 'oidc';
  state: string;
  verifier: string;
  nonce: string;
}

@Injectable()
export class OidcService {
  constructor(
    private readonly client: OidcClient,
    private readonly auth: AuthService,
    private readonly jwt: JwtService,
    private readonly config: AppConfigService,
  ) {}

  async begin(): Promise<{ redirectUrl: string; transactionToken: string }> {
    const env = this.requireClient();
    const discovery = await this.client.discover(env.OIDC_DISCOVERY_URL);
    const state = randomBytes(16).toString('base64url');
    const nonce = randomBytes(16).toString('base64url');
    const verifier = randomBytes(32).toString('base64url');
    const challenge = createHash('sha256').update(verifier).digest('base64url');
    const url = new URL(discovery.authorization_endpoint);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', env.OIDC_CLIENT_ID);
    url.searchParams.set('redirect_uri', env.OIDC_REDIRECT_URI);
    url.searchParams.set('scope', env.OIDC_SCOPES);
    url.searchParams.set('state', state);
    url.searchParams.set('nonce', nonce);
    url.searchParams.set('code_challenge', challenge);
    url.searchParams.set('code_challenge_method', 'S256');
    const transactionToken = await this.jwt.signAsync(
      { purpose: 'oidc', state, verifier, nonce } satisfies OidcTransaction,
      { expiresIn: 600 },
    );
    return { redirectUrl: url.toString(), transactionToken };
  }

  async complete(
    code: string | undefined,
    state: string | undefined,
    transactionToken: string | undefined,
    request: Request,
  ): Promise<IssuedSession> {
    const env = this.requireClient();
    if (!code || !state || !transactionToken) {
      throw new UnauthorizedException();
    }
    const transaction = await this.readTransaction(transactionToken, state);
    const discovery = await this.client.discover(env.OIDC_DISCOVERY_URL);
    const idToken = await this.client.exchangeCode({
      tokenEndpoint: discovery.token_endpoint,
      code,
      codeVerifier: transaction.verifier,
      redirectUri: env.OIDC_REDIRECT_URI,
      clientId: env.OIDC_CLIENT_ID,
      clientSecret: env.OIDC_CLIENT_SECRET,
    });
    const payload = await this.client.verifyIdToken(
      idToken,
      discovery.jwks_uri,
      discovery.issuer,
      env.OIDC_CLIENT_ID,
    );
    if (env.OIDC_ISSUER && payload.iss !== env.OIDC_ISSUER) {
      throw new UnauthorizedException();
    }
    if (payload.nonce !== transaction.nonce) {
      throw new UnauthorizedException();
    }
    const role = resolveOidcRole(payload[env.OIDC_ROLE_CLAIM], {
      claim: env.OIDC_ROLE_CLAIM,
      adminValues: splitList(env.OIDC_ADMIN_VALUES),
      operatorValues: splitList(env.OIDC_OPERATOR_VALUES),
      defaultRole: env.OIDC_DEFAULT_ROLE ?? null,
    });
    if (!role) {
      throw new UnauthorizedException();
    }
    const subject = typeof payload.sub === 'string' ? payload.sub : '';
    const email = z.string().email().safeParse(payload.email);
    if (!subject || !email.success) {
      throw new UnauthorizedException();
    }
    return this.auth.loginWithOidcIdentity(
      {
        subject,
        email: email.data,
        role,
      },
      auditContextFromRequest(request),
    );
  }

  private async readTransaction(token: string, state: string): Promise<OidcTransaction> {
    let payload: Partial<OidcTransaction>;
    try {
      payload = await this.jwt.verifyAsync<OidcTransaction>(token);
    } catch {
      throw new UnauthorizedException();
    }
    if (
      payload.purpose !== 'oidc' ||
      payload.state !== state ||
      !payload.verifier ||
      !payload.nonce
    ) {
      throw new UnauthorizedException();
    }
    return {
      purpose: 'oidc',
      state: payload.state,
      verifier: payload.verifier,
      nonce: payload.nonce,
    };
  }

  private requireClient(): {
    OIDC_DISCOVERY_URL: string;
    OIDC_CLIENT_ID: string;
    OIDC_CLIENT_SECRET: string;
    OIDC_REDIRECT_URI: string;
    OIDC_SCOPES: string;
    OIDC_ISSUER: string | undefined;
    OIDC_ROLE_CLAIM: string;
    OIDC_ADMIN_VALUES: string;
    OIDC_OPERATOR_VALUES: string;
    OIDC_DEFAULT_ROLE: Role | undefined;
  } {
    const env = this.config.env;
    if (
      !env.OIDC_DISCOVERY_URL ||
      !env.OIDC_CLIENT_ID ||
      !env.OIDC_CLIENT_SECRET ||
      !env.OIDC_REDIRECT_URI
    ) {
      throw new NotImplementedException(
        'КриптоАРМ ID sign-in is not configured. Set the OIDC client environment',
      );
    }
    return {
      OIDC_DISCOVERY_URL: env.OIDC_DISCOVERY_URL,
      OIDC_CLIENT_ID: env.OIDC_CLIENT_ID,
      OIDC_CLIENT_SECRET: env.OIDC_CLIENT_SECRET,
      OIDC_REDIRECT_URI: env.OIDC_REDIRECT_URI,
      OIDC_SCOPES: env.OIDC_SCOPES,
      OIDC_ISSUER: env.OIDC_ISSUER,
      OIDC_ROLE_CLAIM: env.OIDC_ROLE_CLAIM,
      OIDC_ADMIN_VALUES: env.OIDC_ADMIN_VALUES,
      OIDC_OPERATOR_VALUES: env.OIDC_OPERATOR_VALUES,
      OIDC_DEFAULT_ROLE: env.OIDC_DEFAULT_ROLE,
    };
  }
}
