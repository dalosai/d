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

type AuthedRequest = Request & { user: AccessTokenPayload };

@Controller('users')
@UseGuards(JwtAuthGuard, PermissionsGuard)
@RequirePermission('users.manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Post()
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
  list(
    @Query('limit') limit?: string,
    @Query('cursor') cursor?: string,
  ): Promise<CursorPage<ConsoleUser>> {
    return this.users.list(limit, cursor);
  }

  @Patch(':id')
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
