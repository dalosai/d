import { Controller, Get, UseGuards } from '@nestjs/common';
import { SERVER_SETTINGS, type SettingDefinition } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';

@Controller('settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SettingsController {
  @Get('schema')
  @RequirePermission('settings.read')
  schema(): { items: readonly SettingDefinition[] } {
    return { items: SERVER_SETTINGS };
  }
}
