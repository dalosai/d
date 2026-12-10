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
  ingestServerEventsRequestSchema,
  type EffectiveConfig,
  type IngestServerEventsResponse,
} from '@cryptoarm/contracts';
import type { Request } from 'express';
import { ZodError } from 'zod';
import { SettingsService } from '../settings/settings.service';
import { ManagementTokenGuard } from './management-token.guard';
import { ServerEventIngestService } from './server-event-ingest.service';

@Controller('management')
@UseGuards(ManagementTokenGuard)
export class ManagementController {
  constructor(
    private readonly settings: SettingsService,
    private readonly serverEvents: ServerEventIngestService,
  ) {}

  @Get('config')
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
