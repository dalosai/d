import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import type { CursorPage, ManagedCertificate } from '@cryptoarm/contracts';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import { CertificatesService } from './certificates.service';

@Controller('certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get()
  @RequirePermission('certificates.read')
  list(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
    @Query('q') q?: string,
    @Query('store') store?: string,
  ): Promise<CursorPage<ManagedCertificate>> {
    return this.certificates.list(limit, cursor, q, store);
  }
}
