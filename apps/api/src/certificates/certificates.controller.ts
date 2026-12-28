import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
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
import { ApiStandardErrors } from '../swagger/api-responses';
import { EXAMPLE_DER_BASE64, EXAMPLE_THUMBPRINT } from '../swagger/http-examples';

type AuthedRequest = Request & { user: AccessTokenPayload };

const importBodySchema = z.object({
  store: z.enum(['ROOT', 'CA', 'MY']),
  derBase64: z.string().min(1),
  password: z.string().optional(),
});

@Controller('certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@ApiTags('Certificates')
@ApiBearerAuth('bearer')
export class CertificatesController {
  constructor(private readonly certificates: CertificatesService) {}

  @Get()
  @RequirePermission('certificates.read')
  @ApiOperation({
    summary: 'Список сертификатов',
    description: 'Курсорная выдача с фильтрами store и поиском q.',
  })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'q', required: false, description: 'Поиск по subject / thumbprint' })
  @ApiQuery({ name: 'store', required: false, enum: ['ROOT', 'CA', 'MY'] })
  @ApiOkResponse({ description: 'Страница сертификатов' })
  @ApiStandardErrors('401', '403', '502')
  list(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
    @Query('q') q?: string,
    @Query('store') store?: string,
  ): Promise<CursorPage<StoredCertificate>> {
    return this.certificates.list(limit, cursor, q, store);
  }

  @Post('sync')
  @HttpCode(200)
  @RequirePermission('certificates.read')
  @ApiOperation({
    summary: 'Синхронизация сертификатов с сервером',
    description:
      'Загружает актуальный список из КриптоАРМ Server и обновляет локальные метаданные. Доступно ADMIN и OPERATOR.',
  })
  @ApiOkResponse({
    description: 'Результат синхронизации',
    schema: {
      example: { synced: 12, removed: 1 },
    },
  })
  @ApiStandardErrors('401', '403', '502', '503', '504')
  sync(): Promise<{ synced: number; removed: number }> {
    return this.certificates.syncFromServer({ force: true, strict: true });
  }

  @Post('import')
  @RequirePermission('certificates.import')
  @ApiOperation({
    summary: 'Импорт сертификата',
    description:
      'Тело JSON: DER в base64. Оператор может импортировать в ROOT и MY; CA — только ADMIN. Запись в журнал обязательна.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['store', 'derBase64'],
      properties: {
        store: { type: 'string', enum: ['ROOT', 'CA', 'MY'], example: 'ROOT' },
        derBase64: { type: 'string', example: EXAMPLE_DER_BASE64 },
        password: {
          type: 'string',
          format: 'password',
          description: 'Для PKCS#12 при необходимости',
        },
      },
    },
  })
  @ApiCreatedResponse({ description: 'Импортированный сертификат' })
  @ApiStandardErrors('400', '401', '403', '502')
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
  @ApiOperation({ summary: 'Карточка сертификата' })
  @ApiParam({ name: 'store', enum: ['ROOT', 'CA', 'MY'] })
  @ApiParam({ name: 'thumbprint', example: EXAMPLE_THUMBPRINT })
  @ApiOkResponse({ description: 'Метаданные сертификата' })
  @ApiStandardErrors('401', '403', '404', '502')
  get(
    @Param('store') store: string,
    @Param('thumbprint') thumbprint: string,
  ): Promise<StoredCertificate> {
    return this.certificates.get(parseStoreParam(store), parseThumbprintParam(thumbprint));
  }

  @Get(':store/:thumbprint/export')
  @RequirePermission('certificates.export')
  @ApiOperation({ summary: 'Экспорт DER', description: 'Возвращает DER сертификата в base64.' })
  @ApiParam({ name: 'store', enum: ['ROOT', 'CA', 'MY'] })
  @ApiParam({ name: 'thumbprint', example: EXAMPLE_THUMBPRINT })
  @ApiOkResponse({ schema: { example: { derBase64: EXAMPLE_DER_BASE64 } } })
  @ApiStandardErrors('401', '403', '404', '502')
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
  @ApiOperation({ summary: 'Удалить сертификат', description: 'Только ADMIN.' })
  @ApiParam({ name: 'store', enum: ['ROOT', 'CA', 'MY'] })
  @ApiParam({ name: 'thumbprint', example: EXAMPLE_THUMBPRINT })
  @ApiOkResponse({ schema: { example: { ok: true } } })
  @ApiStandardErrors('401', '403', '404', '502')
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
  @ApiOperation({ summary: 'Отозвать сертификат', description: 'Только ADMIN.' })
  @ApiParam({ name: 'store', enum: ['ROOT', 'CA', 'MY'] })
  @ApiParam({ name: 'thumbprint', example: EXAMPLE_THUMBPRINT })
  @ApiCreatedResponse({ schema: { example: { ok: true } } })
  @ApiStandardErrors('401', '403', '404', '502')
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
