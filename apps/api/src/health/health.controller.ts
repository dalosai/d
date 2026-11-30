import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import type { HealthResponse } from '@cryptoarm/contracts';
import { Sequelize } from 'sequelize-typescript';

@Controller()
export class HealthController {
  constructor(@InjectConnection() private readonly sequelize: Sequelize) {}

  @Get('health')
  async health(): Promise<HealthResponse> {
    try {
      await this.sequelize.query('SELECT 1');
    } catch {
      throw new ServiceUnavailableException({ status: 'error', db: 'down' });
    }
    return { status: 'ok', db: 'up' };
  }
}
