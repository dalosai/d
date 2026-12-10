import { Injectable } from '@nestjs/common';
import type { Transaction } from 'sequelize';

export const AUDIT_RECORDER = Symbol('AUDIT_RECORDER');

/** Fields a caller may attach. Secrets, including passwords, do not belong here. */
export interface AuditEventInput {
  action: string;
  actorUserId: string | null;
  actorEmail: string | null;
  objectType?: string | null;
  objectId?: string | null;
  metadata?: Readonly<Record<string, unknown>>;
}

export interface AuditRecorder {
  record(event: AuditEventInput, options?: { transaction?: Transaction }): Promise<void>;
}

/** Test double when the database writer must stay disabled. */
@Injectable()
export class NoopAuditRecorder implements AuditRecorder {
  async record(_event: AuditEventInput, _options?: { transaction?: Transaction }): Promise<void> {
    return undefined;
  }
}
