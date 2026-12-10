import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { AuditEvent } from '../database/models/audit-event.model';
import { computeAuditHash } from './audit-hash';

export interface AuditListItem {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  metadata: Record<string, unknown>;
}

export type AuditChainVerification = { ok: true } | { ok: false; reason: string; eventId: string };

@Injectable()
export class AuditService {
  constructor(@InjectModel(AuditEvent) private readonly events: typeof AuditEvent) {}

  async list(
    rawLimit: unknown,
    rawCursor: unknown,
    rawAction?: unknown,
  ): Promise<CursorPage<AuditListItem>> {
    const limit = clampPageLimit(rawLimit);
    const cursor = decodeJournalCursor(rawCursor);
    const action = normalizeAction(rawAction);

    const where = {
      ...(cursor
        ? {
            [Op.or]: [
              { occurredAt: { [Op.lt]: cursor.occurredAt } },
              { occurredAt: cursor.occurredAt, id: { [Op.lt]: cursor.id } },
            ],
          }
        : {}),
      ...(action ? { action } : {}),
    };

    const rows = await this.events.findAll({
      where,
      order: [
        ['occurredAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toListItem),
      nextCursor: rows.length > limit && last ? encodeJournalCursor(last) : null,
    };
  }

  async verifyHashChain(): Promise<AuditChainVerification> {
    const rows = await this.events.findAll({
      order: [
        ['occurredAt', 'ASC'],
        ['id', 'ASC'],
      ],
    });
    let prevHash: string | null = null;
    for (const row of rows) {
      if (row.prevHash !== prevHash) {
        return { ok: false, reason: 'prev_hash mismatch', eventId: row.id };
      }
      const expected = computeAuditHash(prevHash, {
        occurredAt: row.occurredAt.toISOString(),
        actorUserId: row.actorUserId,
        actorEmail: row.actorEmail,
        action: row.action,
        objectType: row.objectType,
        objectId: row.objectId,
        metadata: { ...row.metadata },
      });
      if (row.hash !== expected) {
        return { ok: false, reason: 'hash mismatch', eventId: row.id };
      }
      prevHash = row.hash;
    }
    return { ok: true };
  }
}

function toListItem(row: AuditEvent): AuditListItem {
  return {
    id: row.id,
    occurredAt: row.occurredAt.toISOString(),
    actorUserId: row.actorUserId,
    actorEmail: row.actorEmail,
    action: row.action,
    objectType: row.objectType,
    objectId: row.objectId,
    metadata: { ...row.metadata },
  };
}

function normalizeAction(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid action filter');
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function encodeJournalCursor(row: AuditEvent): string {
  const payload = JSON.stringify({ t: row.occurredAt.toISOString(), id: row.id });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

function decodeJournalCursor(raw: unknown): { occurredAt: Date; id: string } | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid cursor');
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      t?: string;
      id?: string;
    };
    if (
      typeof parsed.t !== 'string' ||
      typeof parsed.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parsed.id)
    ) {
      throw new Error('invalid');
    }
    const occurredAt = new Date(parsed.t);
    if (Number.isNaN(occurredAt.getTime())) {
      throw new Error('invalid');
    }
    return { occurredAt, id: parsed.id };
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}
