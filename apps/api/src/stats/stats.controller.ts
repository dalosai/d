import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { DashboardStats } from '@cryptoarm/contracts';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { ApiStandardErrors } from '../swagger/api-responses';
import { StatsService } from './stats.service';

type AuthedRequest = Request & { user: AccessTokenPayload };

@Controller('stats')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiTags('Dashboard')
@ApiBearerAuth('bearer')
export class StatsController {
  constructor(private readonly stats: StatsService) {}

  @Get()
  @RequirePermission('certificates.read')
  @ApiOperation({
    summary: 'Сводка для дашборда',
    description:
      'Агрегированные метрики консоли. Поля зависят от прав: сертификаты и журнал — ADMIN и OPERATOR; пользователи — только ADMIN.',
  })
  @ApiOkResponse({ description: 'Текущая статистика' })
  @ApiStandardErrors('401', '403')
  get(@Req() request: AuthedRequest): Promise<DashboardStats> {
    return this.stats.snapshot(request.user);
  }
}
