import { applyDecorators } from '@nestjs/common';
import {
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiGatewayTimeoutResponse,
  ApiNotFoundResponse,
  ApiServiceUnavailableResponse,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { ApiErrorResponseDto } from './api-error.schema';

export function ApiStandardErrors(
  ...codes: Array<'400' | '401' | '403' | '404' | '409' | '502' | '503' | '504'>
): MethodDecorator & ClassDecorator {
  const decorators: Array<MethodDecorator & ClassDecorator> = [];
  if (codes.includes('400')) {
    decorators.push(
      ApiBadRequestResponse({ type: ApiErrorResponseDto, description: 'Некорректный запрос' }),
    );
  }
  if (codes.includes('401')) {
    decorators.push(
      ApiUnauthorizedResponse({ type: ApiErrorResponseDto, description: 'Требуется авторизация' }),
    );
  }
  if (codes.includes('403')) {
    decorators.push(
      ApiForbiddenResponse({ type: ApiErrorResponseDto, description: 'Недостаточно прав' }),
    );
  }
  if (codes.includes('404')) {
    decorators.push(ApiNotFoundResponse({ type: ApiErrorResponseDto, description: 'Не найдено' }));
  }
  if (codes.includes('409')) {
    decorators.push(
      ApiConflictResponse({ type: ApiErrorResponseDto, description: 'Конфликт состояния' }),
    );
  }
  if (codes.includes('502')) {
    decorators.push(
      ApiBadGatewayResponse({ type: ApiErrorResponseDto, description: 'Ошибка КриптоАРМ Server' }),
    );
  }
  if (codes.includes('503')) {
    decorators.push(
      ApiServiceUnavailableResponse({
        type: ApiErrorResponseDto,
        description: 'КриптоАРМ Server не настроен',
      }),
    );
  }
  if (codes.includes('504')) {
    decorators.push(
      ApiGatewayTimeoutResponse({
        type: ApiErrorResponseDto,
        description: 'Таймаут КриптоАРМ Server',
      }),
    );
  }
  return applyDecorators(...decorators);
}
