import {
  Body,
  Controller,
  Get,
  NotImplementedException,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  loginRequestSchema,
  type AuthProviders,
  type AuthUser,
  type LoginResponse,
} from '@cryptoarm/contracts';
import type { Request } from 'express';
import { ZodError } from 'zod';
import { BadRequestException } from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { AuthService } from './auth.service';
import type { AccessTokenPayload } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';

@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly config: AppConfigService,
  ) {}

  @Get('providers')
  providers(): AuthProviders {
    return { local: true, oidc: this.config.oidcEnabled };
  }

  @Post('login')
  login(@Body() body: unknown): Promise<LoginResponse> {
    let parsed;
    try {
      parsed = loginRequestSchema.parse(body);
    } catch (error) {
      if (error instanceof ZodError) {
        throw new BadRequestException(error.flatten());
      }
      throw error;
    }
    return this.auth.login(parsed.email, parsed.password);
  }

  @Get('oidc/start')
  oidcStart(): never {
    throw new NotImplementedException(
      'КриптоАРМ ID sign-in is configured in the environment and implemented by backlog task BE-03',
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: Request & { user: AccessTokenPayload }): AuthUser {
    return this.auth.toAuthUser(request.user);
  }
}
