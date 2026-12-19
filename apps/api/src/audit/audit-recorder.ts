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
  ip?: string | null;
  userAgent?: string | null;
  /** When omitted, the writer stamps `new Date()` at append time. */
  occurredAt?: Date;
}

export interface AuditRecorder {
  record(event: AuditEventInput, options?: { transaction?: Transaction }): Promise<void>;
  /**
   * Appends when no row exists with the same `objectType` and `objectId`.
   * Returns false when a matching row is already present (idempotent ingest).
   */
  recordIfAbsent(event: AuditEventInput, options?: { transaction?: Transaction }): Promise<boolean>;
}

/** Test double when the database writer must stay disabled. */
@Injectable()
export class NoopAuditRecorder implements AuditRecorder {
  async record(_event: AuditEventInput, _options?: { transaction?: Transaction }): Promise<void> {
    return undefined;
  }

  async recordIfAbsent(
    _event: AuditEventInput,
    _options?: { transaction?: Transaction },
  ): Promise<boolean> {
    return true;
  }
}
