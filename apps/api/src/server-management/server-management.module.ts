import { Module } from '@nestjs/common';
import { AppConfigModule } from '../config/app-config.module';
import { AppConfigService } from '../config/app-config.service';
import { HttpServerManagementClient } from './http-server-management.client';
import { MockServerManagement } from './mock-server-management';
import { SERVER_MANAGEMENT } from './server-management.tokens';
import { UnconfiguredServerManagement } from './unconfigured-server-management';
import type { ServerManagement } from '@cryptoarm/contracts';

@Module({
  imports: [AppConfigModule],
  providers: [
    HttpServerManagementClient,
    {
      provide: SERVER_MANAGEMENT,
      useFactory: (
        config: AppConfigService,
        http: HttpServerManagementClient,
      ): ServerManagement => {
        if (config.env.NODE_ENV === 'test') {
          return new MockServerManagement();
        }
        if (config.env.CRYPTOARM_SERVER_URL && config.env.MANAGEMENT_TOKEN) {
          return http;
        }
        return new UnconfiguredServerManagement();
      },
      inject: [AppConfigService, HttpServerManagementClient],
    },
  ],
  exports: [SERVER_MANAGEMENT],
})
export class ServerManagementModule {}
