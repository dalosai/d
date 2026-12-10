import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditRecorderModule } from '../audit/audit-recorder.module';
import { AuthModule } from '../auth/auth.module';
import { RefreshToken } from '../database/models/refresh-token.model';
import { User } from '../database/models/user.model';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [AuthModule, AuditRecorderModule, SequelizeModule.forFeature([User, RefreshToken])],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
