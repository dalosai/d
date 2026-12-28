import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import {
  ingestServerEventsRequestSchema,
  SERVER_EVENT_KINDS,
  type EffectiveConfig,
  type IngestServerEventsResponse,
} from '@cryptoarm/contracts';
import type { Request } from 'express';
import { ZodError } from 'zod';
import { SettingsService } from '../settings/settings.service';
import { ManagementTokenGuard } from './management-token.guard';
import { ServerEventIngestService } from './server-event-ingest.service';
import { ApiStandardErrors } from '../swagger/api-responses';

@Controller('management')
@UseGuards(ManagementTokenGuard)
@ApiTags('Management')
@ApiBearerAuth('management-token')
export class ManagementController {
  constructor(
    private readonly settings: SettingsService,
    private readonly serverEvents: ServerEventIngestService,
  ) {}

  @Get('config')
  @ApiOperation({
    summary: 'Эффективная конфигурация',
    description:
      'КриптоАРМ Server опрашивает revision. С `since` — long-poll до изменения revision или таймаута.',
  })
  @ApiQuery({
    name: 'since',
    required: false,
    description: 'Revision; только цифры. Без параметра — снимок сразу.',
    example: '0',
  })
  @ApiOkResponse({ description: 'EffectiveConfig с revision и items' })
  @ApiStandardErrors('400', '401')
  config(
    @Query('since') since: string | undefined,
    @Req() request: Request,
  ): Promise<EffectiveConfig> {
    if (since === undefined) {
      return this.settings.effectiveConfig();
    }
    if (!/^\d+$/.test(since)) {
      throw new BadRequestException();
    }
    const sinceRevision = Number(since);
    const response = request.res;
    if (!response) {
      return this.settings.waitForConfigChange(sinceRevision);
    }
    return this.settings.waitForConfigChange(sinceRevision, {
      onAbort: (handler) => {
        const listener = () => handler();
        request.once('close', listener);
        response.once('close', listener);
        return () => {
          request.removeListener('close', listener);
          response.removeListener('close', listener);
        };
      },
    });
  }

  @Post('events')
  @ApiOperation({
    summary: 'Приём событий с сервера',
    description: 'Пакетная запись audit-событий от КриптоАРМ Server.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['events'],
      properties: {
        events: {
          type: 'array',
          maxItems: 500,
          items: {
            type: 'object',
            required: ['id', 'occurredAt', 'kind', 'message'],
            properties: {
              id: { type: 'string', maxLength: 256, example: 'evt-2026-0001' },
              occurredAt: {
                type: 'string',
                format: 'date-time',
                example: '2026-01-15T10:30:00+03:00',
              },
              kind: { type: 'string', enum: [...SERVER_EVENT_KINDS] },
              message: { type: 'string', maxLength: 8192, example: 'Document signed successfully' },
              metadata: {
                type: 'object',
                additionalProperties: {
                  oneOf: [
                    { type: 'string' },
                    { type: 'number' },
                    { type: 'boolean' },
                    { type: 'null' },
                  ],
                },
                example: { thumbprint: 'a1b2c3…' },
              },
            },
          },
        },
      },
    },
  })
  @ApiOkResponse({ schema: { example: { accepted: 1 } } })
  @ApiStandardErrors('400', '401')
  ingestEvents(@Body() body: unknown): Promise<IngestServerEventsResponse> {
    let parsed;
    try {
      parsed = ingestServerEventsRequestSchema.parse(body);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
    return this.serverEvents.ingest(parsed.events);
  }
}
