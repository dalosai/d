import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('audit-events')
@UseGuards(JwtAuthGuard)
export class AuditController {
  /** Placeholder journal until BE-13 persists immutable events. */
  @Get()
  list(@Query('limit') limit?: string): CursorPage<never> {
    clampPageLimit(limit);
    return { items: [], nextCursor: null };
  }
}
