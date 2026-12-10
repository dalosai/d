import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuthModule } from '../auth/auth.module';
import { AuditEvent } from '../database/models/audit-event.model';
import { AuditController } from './audit.controller';
import { AuditRecorderModule } from './audit-recorder.module';
import { AuditService } from './audit.service';

@Module({
  imports: [AuthModule, AuditRecorderModule, SequelizeModule.forFeature([AuditEvent])],
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditRecorderModule, AuditService],
})
export class AuditModule {}
