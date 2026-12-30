import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuthModule } from '../auth/auth.module';
import { AuditEvent } from '../database/models/audit-event.model';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { User } from '../database/models/user.model';
import { SettingsModule } from '../settings/settings.module';
import { ServerManagementModule } from '../server-management/server-management.module';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';

@Module({
  imports: [
    AuthModule,
    SequelizeModule.forFeature([CertificateMetadata, AuditEvent, User]),
    SettingsModule,
    ServerManagementModule,
  ],
  controllers: [StatsController],
  providers: [StatsService],
})
export class StatsModule {}
