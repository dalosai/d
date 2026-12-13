import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditRecorderModule } from '../audit/audit-recorder.module';
import { AppConfigModule } from '../config/app-config.module';
import { AppConfigService } from '../config/app-config.service';
import { RefreshToken } from '../database/models/refresh-token.model';
import { User } from '../database/models/user.model';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtAuthGuard } from './jwt-auth.guard';
import { OidcClient } from './oidc.client';
import { OidcService } from './oidc.service';
import { PermissionsGuard } from './permissions.guard';

@Module({
  imports: [
    SequelizeModule.forFeature([User, RefreshToken]),
    AuditRecorderModule,
    JwtModule.registerAsync({
      imports: [AppConfigModule],
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        secret: config.env.JWT_SECRET,
        signOptions: { expiresIn: config.env.JWT_ACCESS_TTL_SECONDS },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, OidcClient, OidcService, JwtAuthGuard, PermissionsGuard],
  exports: [JwtAuthGuard, PermissionsGuard, JwtModule, SequelizeModule],
})
export class AuthModule {}
