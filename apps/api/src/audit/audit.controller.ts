import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { CursorPage } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import { AuditService, type AuditListItem } from './audit.service';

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
  ): Promise<CursorPage<AuditListItem>> {
    return this.audit.list(limit, cursor, action);
  }
}
