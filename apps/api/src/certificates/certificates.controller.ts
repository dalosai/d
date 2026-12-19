import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
  canImportCertificateToStore,
  type CursorPage,
  type StoredCertificate,
} from '@cryptoarm/contracts';
import { z, ZodError } from 'zod';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import type { AccessTokenPayload } from '../auth/auth.types';
import { auditContextFromRequest } from '../audit/audit-request-context';
import { assertCertificateImportDerBase64WithinLimit } from './certificate-import.validation';
import { CertificatesService, parseStoreParam, parseThumbprintParam } from './certificates.service';
import type { Request } from 'express';

type AuthedRequest = Request & { user: AccessTokenPayload };

const importBodySchema = z.object({
  store: z.enum(['ROOT', 'CA', 'MY']),
  derBase64: z.string().min(1),
  password: z.string().optional(),
});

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
  ): Promise<CursorPage<StoredCertificate>> {
    return this.certificates.list(limit, cursor, q, store);
  }

  @Post('import')
  @RequirePermission('certificates.import')
  import(@Body() body: unknown, @Req() request: AuthedRequest): Promise<StoredCertificate> {
    try {
      const parsed = importBodySchema.parse(body);
      const role = request.user.role;
      if (!canImportCertificateToStore(role, parsed.store)) {
        throw new ForbiddenException({
          code: CERTIFICATE_IMPORT_CA_FORBIDDEN_CODE,
          message: 'Certificate import into this store is not allowed',
        });
      }
      assertCertificateImportDerBase64WithinLimit(parsed.derBase64);
      return this.certificates.importCertificate(actorFrom(request), {
        store: parsed.store,
        derBase64: parsed.derBase64,
        ...(parsed.password !== undefined ? { password: parsed.password } : {}),
      });
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
  }

  @Get(':store/:thumbprint')
  @RequirePermission('certificates.read')
  get(
    @Param('store') store: string,
    @Param('thumbprint') thumbprint: string,
  ): Promise<StoredCertificate> {
    return this.certificates.get(parseStoreParam(store), parseThumbprintParam(thumbprint));
  }

  @Get(':store/:thumbprint/export')
  @RequirePermission('certificates.export')
  export(
    @Param('store') store: string,
    @Param('thumbprint') thumbprint: string,
  ): Promise<{ derBase64: string }> {
    return this.certificates.exportCertificate(
      parseStoreParam(store),
      parseThumbprintParam(thumbprint),
    );
  }

  @Delete(':store/:thumbprint')
  @RequirePermission('certificates.delete')
  async remove(
    @Param('store') store: string,
    @Param('thumbprint') thumbprint: string,
    @Req() request: AuthedRequest,
  ): Promise<{ ok: true }> {
    await this.certificates.deleteCertificate(
      actorFrom(request),
      parseStoreParam(store),
      parseThumbprintParam(thumbprint),
    );
    return { ok: true };
  }

  @Post(':store/:thumbprint/revoke')
  @RequirePermission('certificates.revoke')
  async revoke(
    @Param('store') store: string,
    @Param('thumbprint') thumbprint: string,
    @Req() request: AuthedRequest,
  ): Promise<{ ok: true }> {
    await this.certificates.revokeCertificate(
      actorFrom(request),
      parseStoreParam(store),
      parseThumbprintParam(thumbprint),
    );
    return { ok: true };
  }
}

function actorFrom(request: AuthedRequest) {
  return {
    actorUserId: request.user.sub,
    actorEmail: request.user.email,
    ...auditContextFromRequest(request),
  };
}
