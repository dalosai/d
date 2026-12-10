import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuthModule } from '../auth/auth.module';
import { SettingChange } from '../database/models/setting-change.model';
import { SettingValue } from '../database/models/setting-value.model';
import { SettingsMeta } from '../database/models/settings-meta.model';
import { SettingsController } from './settings.controller';
import { SettingsService } from './settings.service';

@Module({
  imports: [AuthModule, SequelizeModule.forFeature([SettingValue, SettingsMeta, SettingChange])],
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
