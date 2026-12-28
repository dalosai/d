import type { INestApplication } from '@nestjs/common';
import type { AppConfigService } from './config/app-config.service';
import { setupSwagger, type ConfigureAppOptions } from './swagger';

export function configureApp(
  app: INestApplication,
  config: AppConfigService,
  options: ConfigureAppOptions = {},
): void {
  app.setGlobalPrefix('api', { exclude: ['health'] });
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    exposedHeaders: ['X-Export-Truncated', 'X-Export-Limit'],
  });
  const swaggerEnabled = options.swaggerEnabled ?? config.swaggerEnabled;
  setupSwagger(app, swaggerEnabled);
}
