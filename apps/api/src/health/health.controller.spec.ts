import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';
import type { PrismaService } from '../prisma/prisma.service';

describe('HealthController', () => {
  it('reports the database as up', async () => {
    const prisma = { $queryRaw: jest.fn().mockResolvedValue([1]) } as unknown as PrismaService;
    const controller = new HealthController(prisma);
    await expect(controller.health()).resolves.toEqual({ status: 'ok', db: 'up' });
  });

  it('returns 503 when the database is unreachable', async () => {
    const prisma = {
      $queryRaw: jest.fn().mockRejectedValue(new Error('connect')),
    } as unknown as PrismaService;
    const controller = new HealthController(prisma);
    await expect(controller.health()).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
