import { Module } from '@nestjs/common';
import { AUDIT_RECORDER, NoopAuditRecorder } from './audit-recorder';

@Module({
  providers: [{ provide: AUDIT_RECORDER, useClass: NoopAuditRecorder }],
  exports: [AUDIT_RECORDER],
})
export class AuditRecorderModule {}
