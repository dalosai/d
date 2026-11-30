import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';

@Controller('audit-events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AuditController {
  /** Placeholder journal until BE-13 persists immutable events. */
  @Get()
  @RequirePermission('journal.read')
  list(@Query('limit') limit?: string): CursorPage<never> {
    clampPageLimit(limit);
    return { items: [], nextCursor: null };
  }
}
