import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';

@Controller('certificates')
@UseGuards(JwtAuthGuard)
export class CertificatesController {
  /** Placeholder list until BE-09 stores certificates. */
  @Get()
  list(@Query('limit') limit?: string): CursorPage<never> {
    clampPageLimit(limit);
    return { items: [], nextCursor: null };
  }
}
