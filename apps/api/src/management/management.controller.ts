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
}
