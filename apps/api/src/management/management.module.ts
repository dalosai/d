import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/app-config.module';
import { SettingsModule } from '../settings/settings.module';
import { ManagementController } from './management.controller';
import { ManagementTokenGuard } from './management-token.guard';

@Module({
  imports: [AppConfigModule, SettingsModule],
  controllers: [ManagementController],
  providers: [ManagementTokenGuard],
})
export class ManagementModule {}
