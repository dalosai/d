import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  NotImplementedException,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  changePasswordRequestSchema,
  loginRequestSchema,
  type AuthProviders,
  type AuthUser,
  type LoginResponse,
} from '@cryptoarm/contracts';
import type { Request, Response } from 'express';
import { ZodError, type ZodType } from 'zod';
import { AppConfigService } from '../config/app-config.service';
import { AuthService } from './auth.service';
import type { AccessTokenPayload } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';
import {
  REFRESH_COOKIE_NAME,
  readCookie,
  refreshCookieClearOptions,
  refreshCookieOptions,
} from './refresh-cookie';

type AuthedRequest = Request & { user: AccessTokenPayload };

function parseBody<T>(schema: ZodType<T>, body: unknown): T {
  try {
    return schema.parse(body);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new BadRequestException(error.flatten());
    }
    throw error;
  }
}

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
  async login(
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    const parsed = parseBody(loginRequestSchema, body);
    const session = await this.auth.login(parsed.email, parsed.password);
    this.writeRefreshCookie(response, session.refreshToken);
    return session.body;
  }

  @Post('refresh')
  @HttpCode(200)
  async refresh(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    try {
      const session = await this.auth.refresh(
        readCookie(request.headers.cookie, REFRESH_COOKIE_NAME),
      );
      this.writeRefreshCookie(response, session.refreshToken);
      return session.body;
    } catch (error) {
      this.clearRefreshCookie(response);
      throw error;
    }
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    await this.auth.logout(readCookie(request.headers.cookie, REFRESH_COOKIE_NAME));
    this.clearRefreshCookie(response);
  }

  @Post('password')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async changePassword(
    @Req() request: AuthedRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: Response,
  ): Promise<{ changed: true }> {
    const parsed = parseBody(changePasswordRequestSchema, body);
    await this.auth.changePassword(request.user.sub, parsed.currentPassword, parsed.newPassword);
    this.clearRefreshCookie(response);
    return { changed: true };
  }

  @Get('oidc/start')
  oidcStart(): never {
    throw new NotImplementedException(
      'КриптоАРМ ID sign-in is configured in the environment and implemented by backlog task BE-03',
    );
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@Req() request: AuthedRequest): AuthUser {
    return this.auth.toAuthUser(request.user);
  }

  private writeRefreshCookie(response: Response, refreshToken: string): void {
    response.cookie(
      REFRESH_COOKIE_NAME,
      refreshToken,
      refreshCookieOptions(this.config.env.NODE_ENV, this.config.env.JWT_REFRESH_TTL_SECONDS),
    );
  }

  private clearRefreshCookie(response: Response): void {
    response.clearCookie(REFRESH_COOKIE_NAME, refreshCookieClearOptions(this.config.env.NODE_ENV));
  }
}
