import { Module } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/sequelize';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AuditController } from './audit/audit.controller';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { JwtAuthGuard } from './auth/jwt-auth.guard';
import { PermissionsGuard } from './auth/permissions.guard';
import { OidcService } from './auth/oidc.service';
import { CertificatesController } from './certificates/certificates.controller';
import { CertificatesService } from './certificates/certificates.service';
import { AppConfigService } from './config/app-config.service';
import { configureApp } from './configure-app';
import { HealthController } from './health/health.controller';
import { ManagementController } from './management/management.controller';
import { ManagementTokenGuard } from './management/management-token.guard';
import { ServerEventIngestService } from './management/server-event-ingest.service';
import { SettingsController } from './settings/settings.controller';
import { SettingsService } from './settings/settings.service';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { AuditService } from './audit/audit.service';
import { buildSwaggerDocument } from './swagger';

@Module({
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    SettingsController,
    CertificatesController,
    AuditController,
    ManagementController,
  ],
  providers: [
    {
      provide: getConnectionToken(),
      useValue: { query: jest.fn().mockResolvedValue([[]]) },
    },
    { provide: AuthService, useValue: {} },
    { provide: OidcService, useValue: {} },
    {
      provide: AppConfigService,
      useValue: {
        corsOrigins: ['http://localhost:5173'],
        swaggerEnabled: true,
        oidcEnabled: false,
        env: { NODE_ENV: 'test', JWT_REFRESH_TTL_SECONDS: 1209600 },
      },
    },
    { provide: UsersService, useValue: {} },
    { provide: SettingsService, useValue: {} },
    { provide: CertificatesService, useValue: {} },
    { provide: AuditService, useValue: {} },
    { provide: ServerEventIngestService, useValue: {} },
  ],
})
class SwaggerTestModule {}

const EXPECTED_PATHS = [
  '/health',
  '/api/auth/login',
  '/api/users',
  '/api/settings',
  '/api/certificates',
  '/api/certificates/sync',
  '/api/audit-events',
  '/api/management/config',
  '/api/management/events',
];

const allowGuard = { canActivate: () => true };

async function createSwaggerApp(swaggerEnabled: boolean) {
  const moduleRef = await Test.createTestingModule({ imports: [SwaggerTestModule] })
    .overrideGuard(JwtAuthGuard)
    .useValue(allowGuard)
    .overrideGuard(PermissionsGuard)
    .useValue(allowGuard)
    .overrideGuard(ManagementTokenGuard)
    .useValue(allowGuard)
    .compile();
  const app = moduleRef.createNestApplication();
  const config = app.get(AppConfigService);
  configureApp(app, config, { swaggerEnabled });
  await app.init();
  return app;
}

describe('Swagger', () => {
  it('builds OpenAPI with security schemes and main paths', async () => {
    const app = await createSwaggerApp(true);
    const document = buildSwaggerDocument(app);
    await app.close();

    expect(document.openapi).toMatch(/^3\.0\./);
    expect(document.components?.securitySchemes).toMatchObject({
      bearer: expect.objectContaining({ type: 'http', scheme: 'bearer' }),
      'management-token': expect.objectContaining({ type: 'http', scheme: 'bearer' }),
    });
    for (const path of EXPECTED_PATHS) {
      expect(document.paths).toHaveProperty(path);
    }

    const eventsPost = document.paths?.['/api/management/events']?.post;
    const eventSchema = eventsPost?.requestBody?.content?.['application/json']?.schema?.properties
      ?.events?.items as { properties?: Record<string, unknown> } | undefined;
    expect(eventSchema?.properties).toMatchObject({
      ip: expect.objectContaining({ type: 'string' }),
      userAgent: expect.objectContaining({ type: 'string' }),
      metadata: expect.objectContaining({ type: 'object' }),
    });
  });

  it('serves UI and JSON when enabled', async () => {
    const app = await createSwaggerApp(true);
    const server = app.getHttpServer();

    const html = await request(server).get('/api/docs').expect(200);
    expect(html.text).toContain('swagger-ui');

    const json = await request(server).get('/api/docs-json').expect(200);
    expect(json.body.openapi).toMatch(/^3\.0\./);
    for (const path of EXPECTED_PATHS) {
      expect(json.body.paths).toHaveProperty(path);
    }

    const yaml = await request(server).get('/api/docs-yaml').expect(200);
    expect(yaml.headers['content-type']).toMatch(/text\/yaml/);
    expect(yaml.text).toContain('openapi:');

    await request(server).get('/api/docs/swagger-ui.css').expect(200);
    await request(server).get('/api/docs/swagger-ui-bundle.js').expect(200);

    await app.close();
  });

  it('returns 404 for docs when disabled', async () => {
    const app = await createSwaggerApp(false);
    const server = app.getHttpServer();

    await request(server).get('/api/docs').expect(404);
    await request(server).get('/api/docs-json').expect(404);

    await app.close();
  });
});
