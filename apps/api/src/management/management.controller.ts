import { BadRequestException, Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import type { EffectiveConfig } from '@cryptoarm/contracts';
import type { Request } from 'express';
import { SettingsService } from '../settings/settings.service';
import { ManagementTokenGuard } from './management-token.guard';

@Controller('management')
@UseGuards(ManagementTokenGuard)
export class ManagementController {
  constructor(private readonly settings: SettingsService) {}

  @Get('config')
  config(
    @Query('since') since: string | undefined,
    @Req() request: Request,
  ): Promise<EffectiveConfig> {
    if (since === undefined) {
      return this.settings.effectiveConfig();
    }
    const sinceRevision = Number(since);
    if (!Number.isInteger(sinceRevision) || sinceRevision < 0) {
      throw new BadRequestException();
    }
    const signal = (request as Request & { signal?: AbortSignal }).signal;
    return this.settings.waitForConfigChange(sinceRevision, signal);
  }
}
