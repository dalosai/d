import { resolve } from 'node:path';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AuditModule } from './audit/audit.module';
import { AuthModule } from './auth/auth.module';
import { CertificatesModule } from './certificates/certificates.module';
import { AppConfigModule } from './config/app-config.module';
import { validateEnv } from './config/env';
import { HealthModule } from './health/health.module';
import { DatabaseModule } from './database/database.module';
import { ManagementModule } from './management/management.module';
import { ServerManagementModule } from './server-management/server-management.module';
import { SettingsModule } from './settings/settings.module';
import { StatsModule } from './stats/stats.module';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateEnv,
      envFilePath: [resolve(__dirname, '../.env'), resolve(__dirname, '../../../.env')],
    }),
    AppConfigModule,
    DatabaseModule,
    HealthModule,
    AuthModule,
    SettingsModule,
    ManagementModule,
    ServerManagementModule,
    CertificatesModule,
    AuditModule,
    UsersModule,
    StatsModule,
  ],
})
export class AppModule {}
