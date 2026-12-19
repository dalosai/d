import { BadRequestException } from '@nestjs/common';
import { Op, type WhereOptions } from 'sequelize';

export interface JournalListFilters {
  action: string | null;
  actor: string | null;
  objectType: string | null;
  occurredFrom: Date | null;
  occurredTo: Date | null;
}

export interface JournalCursor {
  occurredAt: Date;
  id: string;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseJournalFilters(input: {
  action?: unknown;
  actor?: unknown;
  objectType?: unknown;
  from?: unknown;
  to?: unknown;
}): JournalListFilters {
  const occurredFrom = parseInstant(input.from, 'from');
  const occurredTo = parseInstant(input.to, 'to');
  if (occurredFrom && occurredTo && occurredFrom.getTime() > occurredTo.getTime()) {
    throw new BadRequestException('Invalid date range: from must not be after to');
  }
  return {
    action: normalizeExactFilter(input.action, 'action'),
    actor: normalizeExactFilter(input.actor, 'actor'),
    objectType: normalizeExactFilter(input.objectType, 'objectType'),
    occurredFrom,
    occurredTo,
  };
}

export function journalListWhere(
  filters: JournalListFilters,
  cursor: JournalCursor | null,
): WhereOptions {
  const parts: WhereOptions[] = [filterClause(filters)];
  if (cursor) {
    parts.push({
      [Op.or]: [
        { occurredAt: { [Op.lt]: cursor.occurredAt } },
        { occurredAt: cursor.occurredAt, id: { [Op.lt]: cursor.id } },
      ],
    });
  }
  return parts.length === 1 ? parts[0]! : { [Op.and]: parts };
}

export function journalExportWhere(
  filters: JournalListFilters,
  cursor: JournalCursor | null,
): WhereOptions {
  const parts: WhereOptions[] = [filterClause(filters)];
  if (cursor) {
    parts.push({
      [Op.or]: [
        { occurredAt: { [Op.gt]: cursor.occurredAt } },
        { occurredAt: cursor.occurredAt, id: { [Op.gt]: cursor.id } },
      ],
    });
  }
  return parts.length === 1 ? parts[0]! : { [Op.and]: parts };
}

function filterClause(filters: JournalListFilters): WhereOptions {
  const clauses: WhereOptions[] = [];
  if (filters.action) {
    clauses.push({ action: filters.action });
  }
  if (filters.objectType) {
    clauses.push({ objectType: filters.objectType });
  }
  if (filters.actor) {
    clauses.push(actorClause(filters.actor));
  }
  if (filters.occurredFrom) {
    clauses.push({ occurredAt: { [Op.gte]: filters.occurredFrom } });
  }
  if (filters.occurredTo) {
    clauses.push({ occurredAt: { [Op.lte]: filters.occurredTo } });
  }
  return clauses.length === 1 ? clauses[0]! : { [Op.and]: clauses };
}

function actorClause(actor: string): WhereOptions {
  if (UUID_RE.test(actor)) {
    return { actorUserId: actor };
  }
  const pattern = `%${escapeLikePattern(actor)}%`;
  return { actorEmail: { [Op.iLike]: pattern } };
}

function normalizeExactFilter(raw: unknown, name: string): string | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException(`Invalid ${name} filter`);
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function parseInstant(raw: unknown, name: string): Date | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException(`Invalid ${name} filter`);
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException(`Invalid ${name} filter`);
  }
  return date;
}

export function escapeLikePattern(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/%/g, '\\%').replace(/_/g, '\\_');
}
