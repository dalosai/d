import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditRecorderModule } from '../audit/audit-recorder.module';
import { AuthModule } from '../auth/auth.module';
import { SettingChange } from '../database/models/setting-change.model';
import { SettingValue } from '../database/models/setting-value.model';
import { SettingsMeta } from '../database/models/settings-meta.model';
import { SettingsController } from './settings.controller';
import { SettingsEncryptionService } from './settings-encryption.service';
import { SettingsRevisionNotifyService } from './settings-revision-notify.service';
import { SettingsService } from './settings.service';

@Module({
  imports: [
    AuthModule,
    AuditRecorderModule,
    SequelizeModule.forFeature([SettingValue, SettingsMeta, SettingChange]),
  ],
  controllers: [SettingsController],
  providers: [SettingsEncryptionService, SettingsRevisionNotifyService, SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
