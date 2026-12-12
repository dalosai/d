import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from '../../src/app.module';
import { AppConfigService } from '../../src/config/app-config.service';
import { configureApp } from '../../src/configure-app';
import { createSequelize, runMigrations } from '../../src/database/migrator';

export function requireDatabaseUrl(): string {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required');
  }
  return databaseUrl;
}

export async function resetDatabase(databaseUrl: string): Promise<void> {
  const setup = createSequelize(databaseUrl);
  await setup.query('DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;');
  await setup.close();
  await runMigrations(databaseUrl);
}

export async function bootIntegrationApp(
  configure?: (app: INestApplication) => void | Promise<void>,
): Promise<INestApplication> {
  const databaseUrl = requireDatabaseUrl();
  await resetDatabase(databaseUrl);
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication();
  configureApp(app, app.get(AppConfigService));
  if (configure) {
    await configure(app);
  }
  await app.init();
  return app;
}
