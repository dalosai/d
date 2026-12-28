import { BadRequestException, Inject, Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import { clampPageLimit, type CursorPage } from '@cryptoarm/contracts';
import { AuditEvent } from '../database/models/audit-event.model';
import { auditCsvHeader, auditEventToCsvRow } from './audit-csv';
import { hashPayloadFromRow, storedHashMatchesRow } from './audit-hash';
import { auditClientFields, type AuditClientContext } from './audit-request-context';
import {
  journalExportWhere,
  journalListWhere,
  parseJournalFilters,
  type JournalListFilters,
} from './audit-journal-filters';
import { AUDIT_RECORDER, type AuditRecorder } from './audit-recorder';
import { DEFAULT_JOURNAL_EXPORT_MAX_ROWS, JOURNAL_EXPORT_MAX_ROWS } from './audit-export-config';

export interface AuditListItem {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
}

export type AuditChainVerification = { ok: true } | { ok: false; reason: string; eventId: string };

export interface JournalExportActor extends AuditClientContext {
  actorUserId: string;
  actorEmail: string;
}

const JOURNAL_EXPORT_BATCH = 500;

export interface JournalCsvExportPlan {
  filters: JournalListFilters;
  truncated: boolean;
  limit: number;
}

@Injectable()
export class AuditService {
  private readonly maxExportRows: number;

  constructor(
    @InjectModel(AuditEvent) private readonly events: typeof AuditEvent,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    @Optional()
    @Inject(JOURNAL_EXPORT_MAX_ROWS)
    maxExportRows?: number,
  ) {
    this.maxExportRows = maxExportRows ?? DEFAULT_JOURNAL_EXPORT_MAX_ROWS;
  }

  async planCsvExport(rawFilters: {
    action?: unknown;
    actor?: unknown;
    objectType?: unknown;
    from?: unknown;
    to?: unknown;
  }): Promise<JournalCsvExportPlan> {
    const filters = parseJournalFilters(rawFilters);
    const truncated = await this.exportWouldTruncate(filters);
    return { filters, truncated, limit: this.maxExportRows };
  }

  async list(
    rawLimit: unknown,
    rawCursor: unknown,
    rawFilters: {
      action?: unknown;
      actor?: unknown;
      objectType?: unknown;
      from?: unknown;
      to?: unknown;
    },
  ): Promise<CursorPage<AuditListItem>> {
    const limit = clampPageLimit(rawLimit);
    const cursor = decodeJournalCursor(rawCursor);
    const filters = parseJournalFilters(rawFilters);

    const where = journalListWhere(filters, cursor);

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

  async *streamExportCsv(
    filters: JournalListFilters,
    actor: JournalExportActor,
  ): AsyncGenerator<string> {
    let exportCursor: { occurredAt: Date; id: string } | null = null;
    let written = 0;

    yield auditCsvHeader();

    while (written < this.maxExportRows) {
      const batchLimit = Math.min(JOURNAL_EXPORT_BATCH, this.maxExportRows - written);
      const rows: AuditEvent[] = await this.events.findAll({
        where: journalExportWhere(filters, exportCursor),
        order: [
          ['occurredAt', 'ASC'],
          ['id', 'ASC'],
        ],
        limit: batchLimit,
      });
      if (rows.length === 0) {
        break;
      }
      for (const row of rows) {
        yield `${auditEventToCsvRow(toListItem(row))}\r\n`;
        written += 1;
      }
      const last = rows[rows.length - 1]!;
      exportCursor = { occurredAt: last.occurredAt, id: last.id };
      if (rows.length < batchLimit) {
        break;
      }
    }

    await this.audit.record({
      action: 'journal.export',
      actorUserId: actor.actorUserId,
      actorEmail: actor.actorEmail,
      ...auditClientFields(actor),
      metadata: {
        rowCount: written,
        filters: exportFilterMetadata(filters),
      },
    });
  }

  private async exportWouldTruncate(filters: JournalListFilters): Promise<boolean> {
    const probe = await this.events.findAll({
      where: journalExportWhere(filters, null),
      order: [
        ['occurredAt', 'ASC'],
        ['id', 'ASC'],
      ],
      limit: 1,
      offset: this.maxExportRows,
      attributes: ['id'],
    });
    return probe.length > 0;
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
      const payload = hashPayloadFromRow(row);
      if (!row.hash || !storedHashMatchesRow(row.hash, prevHash, payload)) {
        return { ok: false, reason: 'hash mismatch', eventId: row.id };
      }
      prevHash = row.hash;
    }
    return { ok: true };
  }
}

function exportFilterMetadata(filters: JournalListFilters): Record<string, string> {
  const meta: Record<string, string> = {};
  if (filters.action) {
    meta.action = filters.action;
  }
  if (filters.actor) {
    meta.actor = filters.actor;
  }
  if (filters.objectType) {
    meta.objectType = filters.objectType;
  }
  if (filters.occurredFrom) {
    meta.from = filters.occurredFrom.toISOString();
  }
  if (filters.occurredTo) {
    meta.to = filters.occurredTo.toISOString();
  }
  return meta;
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
    ip: row.ip,
    userAgent: row.userAgent,
    metadata: { ...row.metadata },
  };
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
