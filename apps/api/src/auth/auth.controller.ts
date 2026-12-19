import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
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
import { auditContextFromRequest } from '../audit/audit-request-context';
import { AppConfigService } from '../config/app-config.service';
import { AuthService } from './auth.service';
import type { AccessTokenPayload } from './auth.types';
import { JwtAuthGuard } from './jwt-auth.guard';
import { OIDC_TXN_COOKIE, oidcTxnClearOptions, oidcTxnCookieOptions } from './oidc-cookie';
import { OidcService } from './oidc.service';
import {
  REFRESH_COOKIE_NAME,
  readCookie,
  refreshCookieClearOptions,
  refreshCookieOptions,
} from './refresh-cookie';

type AuthedRequest = Request & { user: AccessTokenPayload };

function firstQuery(value: string | string[] | undefined): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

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
    private readonly oidc: OidcService,
    private readonly config: AppConfigService,
  ) {}

  @Get('providers')
  providers(): AuthProviders {
    return { local: true, oidc: this.config.oidcEnabled };
  }

  @Post('login')
  async login(
    @Body() body: unknown,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    const parsed = parseBody(loginRequestSchema, body);
    const session = await this.auth.login(
      parsed.email,
      parsed.password,
      auditContextFromRequest(request),
    );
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
    await this.auth.logout(
      readCookie(request.headers.cookie, REFRESH_COOKIE_NAME),
      auditContextFromRequest(request),
    );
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
    await this.auth.changePassword(
      request.user.sub,
      parsed.currentPassword,
      parsed.newPassword,
      auditContextFromRequest(request),
    );
    this.clearRefreshCookie(response);
    return { changed: true };
  }

  @Get('oidc/start')
  async oidcStart(@Res({ passthrough: true }) response: Response): Promise<void> {
    const begun = await this.oidc.begin();
    response.cookie(
      OIDC_TXN_COOKIE,
      begun.transactionToken,
      oidcTxnCookieOptions(this.config.env.NODE_ENV),
    );
    response.redirect(begun.redirectUrl);
  }

  @Get('oidc/callback')
  async oidcCallback(
    @Query('code') code: string | string[] | undefined,
    @Query('state') state: string | string[] | undefined,
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<LoginResponse> {
    response.clearCookie(OIDC_TXN_COOKIE, oidcTxnClearOptions(this.config.env.NODE_ENV));
    const session = await this.oidc.complete(
      firstQuery(code),
      firstQuery(state),
      readCookie(request.headers.cookie, OIDC_TXN_COOKIE),
      request,
    );
    this.writeRefreshCookie(response, session.refreshToken);
    return session.body;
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
