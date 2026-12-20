import { buildCursorPageUrl, apiDownload, downloadBlob, fetchCursorPage } from './client';
import type { AuditListPage, JournalListFilters } from './audit-types';
import { journalFilterParams } from './journalFilterParams';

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
      params: journalFilterParams(args.filters),
      token: args.token,
      signal: args.signal,
    }),

  exportCsv: async (
    filters: JournalListFilters,
    { token, signal }: { token: string | null; signal?: AbortSignal },
  ): Promise<{ truncated: boolean; limit: number | null }> => {
    const url = buildCursorPageUrl('/api/audit-events/export', {
      cursor: null,
      limit: 1,
      params: journalFilterParams(filters),
    });
    const { blob, headers } = await apiDownload(url, { token, signal });
    downloadBlob(blob, 'audit-events.csv');
    const truncated = headers.get('X-Export-Truncated') === 'true';
    const limitRaw = headers.get('X-Export-Limit');
    const limit =
      limitRaw !== null && limitRaw !== '' && Number.isFinite(Number(limitRaw))
        ? Number(limitRaw)
        : null;
    return { truncated, limit };
  },
};
