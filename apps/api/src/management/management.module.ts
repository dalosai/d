import { Module } from '@nestjs/common';
import { AuditRecorderModule } from '../audit/audit-recorder.module';
import { AppConfigModule } from '../config/app-config.module';
import { SettingsModule } from '../settings/settings.module';
import { ManagementController } from './management.controller';
import { ManagementTokenGuard } from './management-token.guard';
import { ServerEventIngestService } from './server-event-ingest.service';

@Module({
  imports: [AppConfigModule, SettingsModule, AuditRecorderModule],
  controllers: [ManagementController],
  providers: [ManagementTokenGuard, ServerEventIngestService],
})
export class ManagementModule {}
