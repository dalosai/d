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
    await this.append(event, options, false);
  }

  async recordIfAbsent(
    event: AuditEventInput,
    options?: { transaction?: Transaction },
  ): Promise<boolean> {
    return this.append(event, options, true);
  }

  private async append(
    event: AuditEventInput,
    options: { transaction?: Transaction } | undefined,
    skipWhenObjectExists: boolean,
  ): Promise<boolean> {
    const run = async (transaction: Transaction) => {
      await this.sequelize.query('SELECT pg_advisory_xact_lock($1)', {
        bind: [AUDIT_CHAIN_ADVISORY_LOCK_KEY],
        transaction,
      });
      const objectType = event.objectType ?? null;
      const objectId = event.objectId ?? null;
      if (skipWhenObjectExists && objectType && objectId) {
        const existing = await this.events.findOne({
          where: { objectType, objectId },
          transaction,
        });
        if (existing) {
          return false;
        }
      }
      const tail = await this.events.findOne({
        order: [
          ['occurredAt', 'DESC'],
          ['id', 'DESC'],
        ],
        transaction,
      });
      let occurredAt = event.occurredAt ?? new Date();
      if (tail && tail.occurredAt.getTime() >= occurredAt.getTime()) {
        occurredAt = new Date(tail.occurredAt.getTime() + 1);
      }
      const metadata = event.metadata ? { ...event.metadata } : {};
      const ip = event.ip ?? null;
      const userAgent = event.userAgent ?? null;
      const occurredAtIso = occurredAt.toISOString();
      const prevHash = tail?.hash ?? null;
      const hashPayload = {
        occurredAt: occurredAtIso,
        actorUserId: event.actorUserId,
        actorEmail: event.actorEmail,
        action: event.action,
        objectType,
        objectId,
        metadata,
        ip,
        userAgent,
      };
      const hash = computeAuditHash(prevHash, hashPayload);
      await this.events.create(
        {
          occurredAt,
          actorUserId: event.actorUserId,
          actorEmail: event.actorEmail,
          action: event.action,
          objectType,
          objectId,
          metadata,
          ip,
          userAgent,
          prevHash,
          hash,
        },
        { transaction },
      );
      return true;
    };

    if (options?.transaction) {
      return run(options.transaction);
    }
    return this.sequelize.transaction(run);
  }
}
