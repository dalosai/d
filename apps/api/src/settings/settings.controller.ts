import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { SERVER_SETTINGS, type CursorPage, type SettingDefinition } from '@cryptoarm/contracts';
import { z, ZodError } from 'zod';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { auditContextFromRequest } from '../audit/audit-request-context';
import {
  SettingsService,
  type SettingHistoryItem,
  type SettingsSnapshot,
} from './settings.service';
import type { Request } from 'express';

type AuthedRequest = Request & { user: AccessTokenPayload };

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

  @Get(':key/history')
  @RequirePermission('settings.read')
  history(
    @Param('key') key: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<CursorPage<SettingHistoryItem>> {
    return this.settings.history(key, limit, cursor);
  }

  @Patch()
  @RequirePermission('settings.write')
  update(@Body() body: unknown, @Req() request: AuthedRequest): Promise<SettingsSnapshot> {
    try {
      const parsed = updateSettingSchema.parse(body);
      return this.settings.write(parsed.key, parsed.value, {
        actorUserId: request.user.sub,
        actorEmail: request.user.email,
        ...auditContextFromRequest(request),
      });
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
  }
}
