import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { AuditEvent } from '../database/models/audit-event.model';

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

@Injectable()
export class AuditService {
  constructor(@InjectModel(AuditEvent) private readonly events: typeof AuditEvent) {}

  async list(
    rawLimit: unknown,
    rawCursor: unknown,
    rawAction?: unknown,
  ): Promise<CursorPage<AuditListItem>> {
    const limit = clampPageLimit(rawLimit);
    const cursor = decodeCursor(rawCursor);
    const action = normalizeAction(rawAction);

    const where = {
      ...(cursor ? { id: { [Op.gt]: cursor } } : {}),
      ...(action ? { action } : {}),
    };

    const rows = await this.events.findAll({
      where,
      order: [['id', 'ASC']],
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toListItem),
      nextCursor: rows.length > limit && last ? encodeCursor(last.id) : null,
    };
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

function encodeCursor(id: string): string {
  return Buffer.from(id, 'utf8').toString('base64url');
}

function decodeCursor(raw: unknown): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid cursor');
  }
  const id = Buffer.from(raw, 'base64url').toString('utf8');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new BadRequestException('Invalid cursor');
  }
  return id;
}
