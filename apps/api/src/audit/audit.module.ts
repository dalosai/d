import { Module } from '@nestjs/common';
import { SequelizeModule } from '@nestjs/sequelize';
import { AuthModule } from '../auth/auth.module';
import { AuditEvent } from '../database/models/audit-event.model';
import { AuditController } from './audit.controller';
import { AuditRecorderModule } from './audit-recorder.module';
import { DEFAULT_JOURNAL_EXPORT_MAX_ROWS, JOURNAL_EXPORT_MAX_ROWS } from './audit-export-config';
import { AuditService } from './audit.service';

@Module({
  imports: [AuthModule, AuditRecorderModule, SequelizeModule.forFeature([AuditEvent])],
  controllers: [AuditController],
  providers: [
    AuditService,
    {
      provide: JOURNAL_EXPORT_MAX_ROWS,
      useFactory: () => {
        const raw = process.env.JOURNAL_EXPORT_MAX_ROWS;
        if (raw === undefined || raw.trim() === '') {
          return DEFAULT_JOURNAL_EXPORT_MAX_ROWS;
        }
        const parsed = Number(raw);
        if (!Number.isFinite(parsed) || parsed < 1) {
          return DEFAULT_JOURNAL_EXPORT_MAX_ROWS;
        }
        return Math.floor(parsed);
      },
    },
  ],
  exports: [AuditRecorderModule, AuditService],
})
export class AuditModule {}
