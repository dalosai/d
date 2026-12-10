import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AppConfigModule } from '../config/app-config.module';
import { AppConfigService } from '../config/app-config.service';
import { CertificateMetadata } from './models/certificate-metadata.model';
import { RefreshToken } from './models/refresh-token.model';
import { SettingValue } from './models/setting-value.model';
import { SettingsMeta } from './models/settings-meta.model';
import { User } from './models/user.model';

@Module({
  imports: [
    SequelizeModule.forRootAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        dialect: 'postgres',
        uri: config.env.DATABASE_URL,
        models: [User, RefreshToken, SettingValue, SettingsMeta, CertificateMetadata],
        autoLoadModels: true,
        synchronize: false,
        logging: false,
      }),
    }),
    SequelizeModule.forFeature([User, RefreshToken]),
  ],
  exports: [SequelizeModule],
})
export class DatabaseModule {}
