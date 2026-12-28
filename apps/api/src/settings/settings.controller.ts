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
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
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
import { ApiStandardErrors } from '../swagger/api-responses';

type AuthedRequest = Request & { user: AccessTokenPayload };

const updateSettingSchema = z.object({
  key: z.string().min(1),
  value: z.string(),
});

@Controller('settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiTags('Settings')
@ApiBearerAuth('bearer')
export class SettingsController {
  constructor(private readonly settings: SettingsService) {}

  @Get('schema')
  @RequirePermission('settings.read')
  @ApiOperation({
    summary: 'Каталог настроек',
    description: 'Метаданные ключей из SERVER_SETTINGS (без значений).',
  })
  @ApiOkResponse({ description: 'Массив определений настроек' })
  @ApiStandardErrors('401', '403')
  schema(): { items: readonly SettingDefinition[] } {
    return { items: SERVER_SETTINGS };
  }

  @Get()
  @RequirePermission('settings.read')
  @ApiOperation({
    summary: 'Текущие значения',
    description: 'Секреты замаскированы; для раскрытия — отдельный эндпоинт (только ADMIN).',
  })
  @ApiOkResponse({ description: 'Снимок настроек и revision' })
  @ApiStandardErrors('401', '403')
  list(): Promise<SettingsSnapshot> {
    return this.settings.snapshot();
  }

  @Get(':key/secret')
  @RequirePermission('settings.secrets.reveal')
  @ApiOperation({
    summary: 'Раскрыть секрет',
    description: 'Только ADMIN. Действие пишется в журнал.',
  })
  @ApiParam({ name: 'key', example: 'TRUSTED_LICENSE' })
  @ApiOkResponse({
    schema: { example: { key: 'TRUSTED_LICENSE', value: '***' } },
    description: 'plaintext значение',
  })
  @ApiStandardErrors('401', '403', '404')
  reveal(@Param('key') key: string): Promise<{ key: string; value: string }> {
    return this.settings.reveal(key);
  }

  @Get(':key/history')
  @RequirePermission('settings.read')
  @ApiOperation({
    summary: 'История изменений ключа',
    description: 'Курсорный список версий значения.',
  })
  @ApiParam({ name: 'key', example: 'AUTH_MODE' })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiOkResponse({ description: 'Страница истории' })
  @ApiStandardErrors('401', '403', '404')
  history(
    @Param('key') key: string,
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<CursorPage<SettingHistoryItem>> {
    return this.settings.history(key, limit, cursor);
  }

  @Patch()
  @RequirePermission('settings.write')
  @ApiOperation({
    summary: 'Записать настройку',
    description: 'Только ADMIN. Увеличивает revision для контура management.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['key', 'value'],
      properties: {
        key: { type: 'string', example: 'AUTH_MODE' },
        value: { type: 'string', example: 'password' },
      },
    },
  })
  @ApiOkResponse({ description: 'Обновлённый снимок' })
  @ApiStandardErrors('400', '401', '403')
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
