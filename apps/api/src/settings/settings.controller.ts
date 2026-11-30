import { Controller, Get, UseGuards } from '@nestjs/common';
import { SERVER_SETTINGS, type SettingDefinition } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('settings')
@UseGuards(JwtAuthGuard)
export class SettingsController {
  @Get('schema')
  schema(): { items: readonly SettingDefinition[] } {
    return { items: SERVER_SETTINGS };
  }
}
