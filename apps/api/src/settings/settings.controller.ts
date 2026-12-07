import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { SERVER_SETTINGS, type SettingDefinition } from '@cryptoarm/contracts';
import { z, ZodError } from 'zod';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import { SettingsService, type SettingsSnapshot } from './settings.service';

const updateSettingSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
});

@Controller('settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('schema')
  @RequirePermission('settings.read')
  schema(): { items: readonly SettingDefinition[] } {
    return { items: SERVER_SETTINGS };
  }

  @Get()
  @RequirePermission('settings.read')
  list(): Promise<SettingsSnapshot> {
    return this.settings.snapshot();
  }

  @Get(':key/secret')
  @RequirePermission('settings.secrets.reveal')
  reveal(@Param('key') key: string): Promise<{ key: string; value: string }> {
    return this.settings.reveal(key);
  }

  @Patch()
  @RequirePermission('settings.write')
  update(@Body() body: unknown): Promise<SettingsSnapshot> {
    try {
      const parsed = updateSettingSchema.parse(body);
      return this.settings.write(parsed.key, parsed.value);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
  }
}
