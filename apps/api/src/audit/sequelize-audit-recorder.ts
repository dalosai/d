import { Injectable } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import type { Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AuditEvent } from '../database/models/audit-event.model';
import { computeAuditHash } from './audit-hash';
import type { AuditEventInput, AuditRecorder } from './audit-recorder';

/** Serializes hash-chain appends across concurrent transactions. */
const AUDIT_CHAIN_ADVISORY_LOCK_KEY = 484_280_013;

@Injectable()
export class SequelizeAuditRecorder implements AuditRecorder {
  constructor(
    @InjectModel(AuditEvent) private readonly events: typeof AuditEvent,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

  async record(event: AuditEventInput, options?: { transaction?: Transaction }): Promise<void> {
    const run = async (transaction: Transaction) => {
      await this.sequelize.query('SELECT pg_advisory_xact_lock($1)', {
        bind: [AUDIT_CHAIN_ADVISORY_LOCK_KEY],
        transaction,
      });
      const tail = await this.events.findOne({
        order: [
          ['occurredAt', 'DESC'],
          ['id', 'DESC'],
        ],
        transaction,
      });
      const occurredAt = new Date();
      const metadata = event.metadata ? { ...event.metadata } : {};
      const occurredAtIso = occurredAt.toISOString();
      const prevHash = tail?.hash ?? null;
      const hashPayload = {
        occurredAt: occurredAtIso,
        actorUserId: event.actorUserId,
        actorEmail: event.actorEmail,
        action: event.action,
        objectType: event.objectType ?? null,
        objectId: event.objectId ?? null,
        metadata,
      };
      const hash = computeAuditHash(prevHash, hashPayload);
      await this.events.create(
        {
          occurredAt,
          actorUserId: event.actorUserId,
          actorEmail: event.actorEmail,
          action: event.action,
          objectType: event.objectType ?? null,
          objectId: event.objectId ?? null,
          metadata,
          prevHash,
          hash,
        },
        { transaction },
      );
    };

    if (options?.transaction) {
      await run(options.transaction);
      return;
    }
    await this.sequelize.transaction(run);
  }
}
