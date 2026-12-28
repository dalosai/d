import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import type { CursorPage } from '@cryptoarm/contracts';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { auditContextFromRequest } from './audit-request-context';
import { ClientDisconnectedError, writeResponseChunk } from './audit-response';
import { AuditService, type AuditListItem } from './audit.service';
import { ApiStandardErrors } from '../swagger/api-responses';

type AuthedRequest = Request & { user: AccessTokenPayload };

@Controller('audit-events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiTags('Audit')
@ApiBearerAuth('bearer')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermission('journal.read')
  @ApiOperation({
    summary: 'Журнал событий',
    description: 'Курсорный список с фильтрами по действию, актору и датам.',
  })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'actor', required: false })
  @ApiQuery({ name: 'objectType', required: false })
  @ApiQuery({ name: 'from', required: false, description: 'ISO 8601' })
  @ApiQuery({ name: 'to', required: false, description: 'ISO 8601' })
  @ApiOkResponse({ description: 'Страница событий' })
  @ApiStandardErrors('401', '403')
  list(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
    @Query('action') action?: string,
    @Query('actor') actor?: string,
    @Query('objectType') objectType?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<CursorPage<AuditListItem>> {
    return this.audit.list(limit, cursor, { action, actor, objectType, from, to });
  }

  @Get('export')
  @RequirePermission('journal.export')
  @ApiOperation({
    summary: 'Экспорт журнала в CSV',
    description:
      'Ответ `text/csv`; заголовки `X-Export-Truncated` и `X-Export-Limit` указывают обрезку по лимиту.',
  })
  @ApiProduces('text/csv')
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'actor', required: false })
  @ApiQuery({ name: 'objectType', required: false })
  @ApiQuery({ name: 'from', required: false })
  @ApiQuery({ name: 'to', required: false })
  @ApiOkResponse({
    description: 'Поток CSV',
    content: { 'text/csv': { schema: { type: 'string' } } },
  })
  @ApiStandardErrors('401', '403')
  async exportCsv(
    @Query('action') action: string | undefined,
    @Query('actor') actor: string | undefined,
    @Query('objectType') objectType: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Req() request: AuthedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const plan = await this.audit.planCsvExport({ action, actor, objectType, from, to });

    response.setHeader('X-Export-Truncated', plan.truncated ? 'true' : 'false');
    response.setHeader('X-Export-Limit', String(plan.limit));
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="audit-events.csv"');
    response.status(200);

    const exportActor = {
      actorUserId: request.user.sub,
      actorEmail: request.user.email,
      ...auditContextFromRequest(request),
    };

    try {
      for await (const chunk of this.audit.streamExportCsv(plan.filters, exportActor)) {
        await writeResponseChunk(response, chunk);
      }
      response.end();
    } catch (err) {
      if (err instanceof ClientDisconnectedError) {
        return;
      }
      throw err;
    }
  }
}
