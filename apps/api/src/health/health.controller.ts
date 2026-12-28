import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import type { HealthResponse } from '@cryptoarm/contracts';
import { ApiOperation, ApiResponse, ApiServiceUnavailableResponse, ApiTags } from '@nestjs/swagger';
import { Sequelize } from 'sequelize-typescript';
import { ApiErrorResponseDto } from '../swagger/api-error.schema';

@Controller()
@ApiTags('Health')
export class HealthController {
  constructor(@InjectConnection() private readonly sequelize: Sequelize) {}

  @Get('health')
  @ApiOperation({
    summary: 'Проверка состояния',
    description: 'Публичный health-check: доступность API и подключения к PostgreSQL.',
  })
  @ApiResponse({
    status: 200,
    description: 'Сервис и база данных доступны',
    schema: {
      example: { status: 'ok', db: 'up' },
    },
  })
  @ApiServiceUnavailableResponse({
    type: ApiErrorResponseDto,
    description: 'База данных недоступна',
  })
  async health(): Promise<HealthResponse> {
    try {
      await this.sequelize.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'error', db: 'down' });
    }
    return { status: 'ok', db: 'up' };
  }
}
