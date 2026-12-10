import type { AuditListItem } from './audit.service';

const CSV_HEADER = 'id,occurredAt,actorUserId,actorEmail,action,objectType,objectId,metadata\r\n';

export function auditCsvHeader(): string {
  return CSV_HEADER;
}

export function auditEventToCsvRow(item: AuditListItem): string {
  return [
    csvCell(item.id),
    csvCell(item.occurredAt),
    csvCell(item.actorUserId),
    csvCell(item.actorEmail),
    csvCell(item.action),
    csvCell(item.objectType),
    csvCell(item.objectId),
    csvCell(JSON.stringify(item.metadata)),
  ].join(',');
}

function csvCell(raw: string | null): string {
  const value = guardCsvFormula(injectionSafeString(raw));
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

function injectionSafeString(raw: string | null): string {
  return raw ?? '';
}

/** Prefix dangerous spreadsheet formula starters so Excel/LibreOffice do not execute cell values. */
export function guardCsvFormula(value: string): string {
  if (!value) {
    return value;
  }
  const first = value.charCodeAt(0);
  if (first === 0x09 || first === 0x0d) {
    return `'${value}`;
  }
  const lead = value[0]!;
  if (lead === '=' || lead === '+' || lead === '-' || lead === '@' || lead === '|') {
    return `'${value}`;
  }
  return value;
}
