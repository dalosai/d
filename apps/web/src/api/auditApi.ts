import { buildCursorPageUrl, apiDownload, downloadBlob, fetchCursorPage } from './client';
import type { AuditListPage, JournalListFilters } from './audit-types';

function filterParams(filters: JournalListFilters): Record<string, string | undefined> {
  return {
    action: filters.action?.trim() || undefined,
    actor: filters.actor?.trim() || undefined,
    objectType: filters.objectType?.trim() || undefined,
    from: filters.from?.trim() || undefined,
    to: filters.to?.trim() || undefined,
  };
}

export const auditApi = {
  list: (args: {
    cursor: string | null;
    limit: number;
    filters: JournalListFilters;
    token: string | null;
    signal: AbortSignal;
  }): Promise<AuditListPage> =>
    fetchCursorPage('/api/audit-events', {
      cursor: args.cursor,
      limit: args.limit,
      params: filterParams(args.filters),
      token: args.token,
      signal: args.signal,
    }),

  exportCsv: async (
    filters: JournalListFilters,
    { token, signal }: { token: string | null; signal?: AbortSignal },
  ): Promise<void> => {
    const url = buildCursorPageUrl('/api/audit-events/export', {
      cursor: null,
      limit: 1,
      params: filterParams(filters),
    });
    const blob = await apiDownload(url, { token, signal });
    downloadBlob(blob, 'audit-events.csv');
  },
};
