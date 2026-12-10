import { Controller, Get, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { CursorPage } from '@cryptoarm/contracts';
import type { Request, Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { AuditService, type AuditListItem } from './audit.service';

type AuthedRequest = Request & { user: AccessTokenPayload };

@Controller('audit-events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermission('journal.read')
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
  async exportCsv(
    @Query('action') action: string | undefined,
    @Query('actor') actor: string | undefined,
    @Query('objectType') objectType: string | undefined,
    @Query('from') from: string | undefined,
    @Query('to') to: string | undefined,
    @Req() request: AuthedRequest,
    @Res() response: Response,
  ): Promise<void> {
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader('Content-Disposition', 'attachment; filename="audit-events.csv"');
    response.status(200);
    for await (const chunk of this.audit.streamExportCsv(
      { action, actor, objectType, from, to },
      {
        actorUserId: request.user.sub,
        actorEmail: request.user.email,
      },
    )) {
      response.write(chunk);
    }
    response.end();
  }
}
