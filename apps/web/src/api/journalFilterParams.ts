import type { JournalListFilters } from './audit-types';

/** Maps a datetime-local field to an ISO UTC instant for the audit API. */
export function journalFilterDatetimeToUtcIso(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) {
    return undefined;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return date.toISOString();
}

export function journalFilterParams(
  filters: JournalListFilters,
): Record<string, string | undefined> {
  return {
    action: filters.action?.trim() || undefined,
    actor: filters.actor?.trim() || undefined,
    objectType: filters.objectType?.trim() || undefined,
    from: journalFilterDatetimeToUtcIso(filters.from),
    to: journalFilterDatetimeToUtcIso(filters.to),
  };
}
