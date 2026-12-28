import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppEnv, corsOrigins, oidcEnabled } from './env';

@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<AppEnv, true>) {}

  get env(): AppEnv {
    return {
      NODE_ENV: this.config.get('NODE_ENV', { infer: true }),
      PORT: this.config.get('PORT', { infer: true }),
      DATABASE_URL: this.config.get('DATABASE_URL', { infer: true }),
      JWT_SECRET: this.config.get('JWT_SECRET', { infer: true }),
      JWT_ACCESS_TTL_SECONDS: this.config.get('JWT_ACCESS_TTL_SECONDS', { infer: true }),
      JWT_REFRESH_TTL_SECONDS: this.config.get('JWT_REFRESH_TTL_SECONDS', { infer: true }),
      ADMIN_EMAIL: this.config.get('ADMIN_EMAIL', { infer: true }),
      ADMIN_PASSWORD: this.config.get('ADMIN_PASSWORD', { infer: true }),
      CORS_ORIGIN: this.config.get('CORS_ORIGIN', { infer: true }),
      OIDC_DISCOVERY_URL: this.config.get('OIDC_DISCOVERY_URL', { infer: true }),
      OIDC_CLIENT_ID: this.config.get('OIDC_CLIENT_ID', { infer: true }),
      OIDC_CLIENT_SECRET: this.config.get('OIDC_CLIENT_SECRET', { infer: true }),
      OIDC_REDIRECT_URI: this.config.get('OIDC_REDIRECT_URI', { infer: true }),
      OIDC_SCOPES: this.config.get('OIDC_SCOPES', { infer: true }),
      OIDC_ISSUER: this.config.get('OIDC_ISSUER', { infer: true }),
      OIDC_ROLE_CLAIM: this.config.get('OIDC_ROLE_CLAIM', { infer: true }),
      OIDC_ADMIN_VALUES: this.config.get('OIDC_ADMIN_VALUES', { infer: true }),
      OIDC_OPERATOR_VALUES: this.config.get('OIDC_OPERATOR_VALUES', { infer: true }),
      OIDC_DEFAULT_ROLE: this.config.get('OIDC_DEFAULT_ROLE', { infer: true }),
      OIDC_AUTO_CREATE: this.config.get('OIDC_AUTO_CREATE', { infer: true }),
      CRYPTOARM_SERVER_URL: this.config.get('CRYPTOARM_SERVER_URL', { infer: true }),
      MANAGEMENT_TOKEN: this.config.get('MANAGEMENT_TOKEN', { infer: true }),
      SETTINGS_ENCRYPTION_KEY: this.config.get('SETTINGS_ENCRYPTION_KEY', { infer: true }),
      SWAGGER_ENABLED: this.config.get('SWAGGER_ENABLED', { infer: true }),
    };
  }

  get swaggerEnabled(): boolean {
    return this.env.SWAGGER_ENABLED;
  }

  get port(): number {
    return this.env.PORT;
  }

  get corsOrigins(): string[] {
    return corsOrigins(this.env);
  }

  get oidcEnabled(): boolean {
    return oidcEnabled(this.env);
  }
}
