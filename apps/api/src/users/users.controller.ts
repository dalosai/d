import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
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
  createConsoleUserSchema,
  updateConsoleUserSchema,
  type ConsoleUser,
  type CursorPage,
} from '@cryptoarm/contracts';
import { ZodError } from 'zod';
import type { Request } from 'express';
import type { AccessTokenPayload } from '../auth/auth.types';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { PermissionsGuard } from '../auth/permissions.guard';
import { RequirePermission } from '../auth/require-permission.decorator';
import { auditContextFromRequest } from '../audit/audit-request-context';
import { UsersService } from './users.service';
import { ApiStandardErrors } from '../swagger/api-responses';
import { EXAMPLE_EMAIL, EXAMPLE_UUID } from '../swagger/http-examples';

type AuthedRequest = Request & { user: AccessTokenPayload };

@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('users.manage')
@ApiTags('Users')
@ApiBearerAuth('bearer')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
  @ApiOperation({
    summary: 'Создать пользователя',
    description: 'Только ADMIN. Создаёт локальную учётную запись консоли.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password', 'role'],
      properties: {
        email: { type: 'string', format: 'email', example: 'operator@example.com' },
        password: { type: 'string', format: 'password', example: 'OperatorPass123!' },
        role: { type: 'string', enum: ['ADMIN', 'OPERATOR'] },
      },
    },
  })
  @ApiCreatedResponse({ description: 'Созданный пользователь' })
  @ApiStandardErrors('400', '401', '403', '409')
  create(@Body() body: unknown, @Req() request: AuthedRequest): Promise<ConsoleUser> {
    try {
      return this.users.create(createConsoleUserSchema.parse(body), {
        actorUserId: request.user.sub,
        actorEmail: request.user.email,
        ...auditContextFromRequest(request),
      });
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
  }

  @Get()
  @ApiOperation({ summary: 'Список пользователей', description: 'Курсорная пагинация.' })
  @ApiQuery({ name: 'limit', required: false, example: '20' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiOkResponse({
    schema: {
      example: {
        items: [{ id: EXAMPLE_UUID, email: EXAMPLE_EMAIL, role: 'ADMIN', disabled: false }],
        nextCursor: null,
      },
    },
  })
  @ApiStandardErrors('401', '403')
  list(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<CursorPage<ConsoleUser>> {
    return this.users.list(limit, cursor);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Изменить пользователя',
    description: 'Смена роли или флага `disabled`. Нужно хотя бы одно из полей.',
  })
  @ApiParam({ name: 'id', format: 'uuid', example: EXAMPLE_UUID })
  @ApiBody({
    schema: {
      type: 'object',
      minProperties: 1,
      properties: {
        role: { type: 'string', enum: ['ADMIN', 'OPERATOR'] },
        disabled: { type: 'boolean', example: false },
      },
    },
  })
  @ApiOkResponse({ description: 'Обновлённый пользователь' })
  @ApiStandardErrors('400', '401', '403', '404')
  update(
    @Param('id') id: string,
    @Body() body: unknown,
    @Req() request: AuthedRequest,
  ): Promise<ConsoleUser> {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException('Invalid user id');
    }
    try {
      return this.users.update(id, updateConsoleUserSchema.parse(body), {
        actorUserId: request.user.sub,
        actorEmail: request.user.email,
        ...auditContextFromRequest(request),
      });
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
  }
}
