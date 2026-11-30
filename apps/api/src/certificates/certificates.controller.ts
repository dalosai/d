import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';

@Controller('certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificatesController {
  /** Placeholder list until BE-09 stores certificates. */
  @Get()
  @RequirePermission('certificates.read')
  list(@Query('limit') limit?: string): CursorPage<never> {
    clampPageLimit(limit);
    return { items: [], nextCursor: null };
  }
}
