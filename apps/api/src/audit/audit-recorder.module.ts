import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuditEvent } from '../database/models/audit-event.model';
import { AUDIT_RECORDER } from './audit-recorder';
import { SequelizeAuditRecorder } from './sequelize-audit-recorder';

@Module({
  imports: [SequelizeModule.forFeature([AuditEvent])],
  providers: [
    SequelizeAuditRecorder,
    {
      provide: AUDIT_RECORDER,
      useExisting: SequelizeAuditRecorder,
    },
  ],
  exports: [AUDIT_RECORDER],
})
export class AuditRecorderModule {}
