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
  let index = 0;
  while (index < value.length && isLeadingCsvWhitespace(value.charCodeAt(index))) {
    index += 1;
  }
  if (index >= value.length) {
    return value;
  }
  const code = value.charCodeAt(index);
  if (code === 0x09 || code === 0x0d) {
    return `'${value}`;
  }
  const lead = value[index]!;
  if (lead === '=' || lead === '+' || lead === '-' || lead === '@') {
    return `'${value}`;
  }
  return value;
}

function isLeadingCsvWhitespace(code: number): boolean {
  return code === 0x20 || code === 0x09 || code === 0x0a || code === 0x0d || code === 0xa0;
}
