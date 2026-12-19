import type { INestApplication } from '@nestjs/common';
import type { AppConfigService } from './config/app-config.service';

export function configureApp(app: INestApplication, config: AppConfigService): void {
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    exposedHeaders: ['X-Export-Truncated', 'X-Export-Limit'],
  });
}
