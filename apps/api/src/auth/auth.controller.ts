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
  ApiBearerAuth,
  ApiBody,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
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
import { ApiStandardErrors } from '../swagger/api-responses';
import { EXAMPLE_EMAIL, EXAMPLE_PASSWORD } from '../swagger/http-examples';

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
@ApiTags('Auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly oidc: OidcService,
    private readonly config: AppConfigService,
  ) {}

  @Get('providers')
  @ApiOperation({
    summary: 'Способы входа',
    description: 'Публичный список доступных провайдеров аутентификации для UI.',
  })
  @ApiOkResponse({
    schema: { example: { local: true, oidc: false } },
  })
  providers(): AuthProviders {
    return { local: true, oidc: this.config.oidcEnabled };
  }

  @Post('login')
  @ApiOperation({
    summary: 'Вход по email и паролю',
    description:
      'Устанавливает httpOnly cookie с refresh-токеном и возвращает access token (JWT) для заголовка Authorization.',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email', example: EXAMPLE_EMAIL },
        password: { type: 'string', format: 'password', example: EXAMPLE_PASSWORD },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Успешный вход',
    schema: {
      example: {
        accessToken: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9…',
        tokenType: 'Bearer',
        expiresIn: 900,
        user: { id: '550e8400-e29b-41d4-a716-446655440000', email: EXAMPLE_EMAIL, role: 'ADMIN' },
      },
    },
  })
  @ApiStandardErrors('400', '401')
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
  @ApiOperation({
    summary: 'Обновление access token',
    description: 'Читает refresh-токен из httpOnly cookie и выдаёт новую пару токенов.',
  })
  @ApiOkResponse({ description: 'Новый access token (как при login)' })
  @ApiStandardErrors('401')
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
  @ApiOperation({
    summary: 'Выход',
    description: 'Отзывает refresh-сессию и очищает cookie.',
  })
  @ApiNoContentResponse({ description: 'Сессия завершена' })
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
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Смена пароля', description: 'Только для локальных учётных записей.' })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['currentPassword', 'newPassword'],
      properties: {
        currentPassword: { type: 'string', format: 'password', example: EXAMPLE_PASSWORD },
        newPassword: { type: 'string', format: 'password', example: 'NewSecurePass456!' },
      },
    },
  })
  @ApiOkResponse({ schema: { example: { changed: true } } })
  @ApiStandardErrors('400', '401')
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
  @ApiOperation({
    summary: 'Начало входа через OIDC',
    description:
      'Публичный редирект на провайдера (КриптоАРМ ID). Доступен только при настроенном OIDC.',
  })
  @ApiResponse({ status: 302, description: 'Редирект на authorization endpoint' })
  @ApiResponse({ status: 503, description: 'OIDC не настроен' })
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
  @ApiOperation({
    summary: 'Callback OIDC',
    description:
      'Публичный обработчик возврата от провайдера; устанавливает refresh cookie и возвращает JWT.',
  })
  @ApiQuery({ name: 'code', required: true, description: 'Authorization code от провайдера' })
  @ApiQuery({ name: 'state', required: true, description: 'CSRF state' })
  @ApiOkResponse({ description: 'Тело как при login' })
  @ApiStandardErrors('400', '401')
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
  @ApiBearerAuth('bearer')
  @ApiOperation({ summary: 'Текущий пользователь', description: 'Профиль по access token.' })
  @ApiOkResponse({
    schema: {
      example: { id: '550e8400-e29b-41d4-a716-446655440000', email: EXAMPLE_EMAIL, role: 'ADMIN' },
    },
  })
  @ApiStandardErrors('401')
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
