import { Injectable, UnauthorizedException } from '@nestjs/common';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { z } from 'zod';

const discoverySchema = z.object({
  issuer: z.string().url(),
  authorization_endpoint: z.string().url(),
  token_endpoint: z.string().url(),
  jwks_uri: z.string().url(),
  end_session_endpoint: z.string().url().optional(),
});

export type OidcDiscovery = z.infer<typeof discoverySchema>;

export interface OidcCodeExchange {
  tokenEndpoint: string;
  code: string;
  codeVerifier: string;
  redirectUri: string;
  clientId: string;
  clientSecret: string;
}

@Injectable()
export class OidcClient {
  async discover(discoveryUrl: string): Promise<OidcDiscovery> {
    const document = await this.readJson(discoveryUrl);
    const parsed = discoverySchema.safeParse(document);
    if (!parsed.success) {
      throw new UnauthorizedException();
    }
    return parsed.data;
  }

  async exchangeCode(input: OidcCodeExchange): Promise<string> {
    let response: Response;
    try {
      response = await fetch(input.tokenEndpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: input.code,
          redirect_uri: input.redirectUri,
          client_id: input.clientId,
          client_secret: input.clientSecret,
          code_verifier: input.codeVerifier,
        }),
        signal: AbortSignal.timeout(5000),
      });
    } catch {
      throw new UnauthorizedException();
    }
    if (!response.ok) {
      throw new UnauthorizedException();
    }
    const document = (await response.json()) as { id_token?: unknown };
    if (typeof document.id_token !== 'string' || document.id_token.length === 0) {
      throw new UnauthorizedException();
    }
    return document.id_token;
  }

  async verifyIdToken(
    idToken: string,
    jwksUri: string,
    issuer: string,
    audience: string,
  ): Promise<JWTPayload> {
    try {
      const jwks = createRemoteJWKSet(new URL(jwksUri));
      const { payload } = await jwtVerify(idToken, jwks, { issuer, audience });
      return payload;
    } catch {
      throw new UnauthorizedException();
    }
  }

  private async readJson(url: string): Promise<unknown> {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(5000) });
      if (!response.ok) {
        throw new UnauthorizedException();
      }
      return await response.json();
    } catch (error) {
      if (error instanceof UnauthorizedException) {
        throw error;
      }
      throw new UnauthorizedException();
    }
  }
}
