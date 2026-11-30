import { ServiceUnavailableException } from '@nestjs/common';
import { Sequelize } from 'sequelize-typescript';
import { HealthController } from './health.controller';

describe('HealthController', () => {
  it('reports the database as up', async () => {
    const sequelize = { query: jest.fn().mockResolvedValue([[]]) } as unknown as Sequelize;
    const controller = new HealthController(sequelize);
    await expect(controller.health()).resolves.toEqual({ status: 'ok', db: 'up' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const sequelize = {
      query: jest.fn().mockRejectedValue(new Error('connect')),
    } as unknown as Sequelize;
    const controller = new HealthController(sequelize);
    await expect(controller.health()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
