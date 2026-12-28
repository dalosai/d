import { hasPermission } from '@cryptoarm/contracts';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { auditApi } from '../api/auditApi';
import type { AuditListItem, JournalListFilters } from '../api/audit-types';
import { useAuth } from '../auth/AuthProvider';
import { InfiniteList } from '../components/InfiniteList';
import {
  JournalFilters,
  emptyJournalFilters,
  serializeJournalFilters,
} from '../components/JournalFilters';
import { JournalEventDetailsModal } from '../components/JournalEventDetailsModal';
import { JournalEventRow } from '../components/JournalEventRow';
import { Icon } from '../components/Icon';
import { PageTitle } from '../components/PageTitle';

export function JournalPage() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [draftFilters, setDraftFilters] = useState<JournalListFilters>(emptyJournalFilters);
  const [committedFilters, setCommittedFilters] = useState<JournalListFilters>(emptyJournalFilters);
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportTruncatedWarning, setExportTruncatedWarning] = useState<string | null>(null);
  const [detailsItem, setDetailsItem] = useState<AuditListItem | null>(null);

  const canExport = user ? hasPermission(user.role, 'journal.export') : false;

  const fetchPage = useCallback(
    (args: { cursor: string | null; limit: number; q: string; signal: AbortSignal }) =>
      auditApi.list({
        cursor: args.cursor,
        limit: args.limit,
        filters: committedFilters,
        token,
        signal: args.signal,
      }),
    [committedFilters, token],
  );

  const exportCsv = async () => {
    setExportBusy(true);
    setExportError(null);
    setExportTruncatedWarning(null);
    try {
      const result = await auditApi.exportCsv(committedFilters, { token });
      if (result.truncated) {
        setExportTruncatedWarning(
          result.limit !== null
            ? t('journal.exportTruncatedWithLimit', { limit: result.limit })
            : t('journal.exportTruncated'),
        );
      }
    } catch (caught) {
      if (caught instanceof ApiError && caught.status === 403) {
        setExportError(t('journal.exportForbidden'));
      } else {
        setExportError(t('journal.exportFailed'));
      }
    } finally {
      setExportBusy(false);
    }
  };

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }

  return (
    <section>
      <header className="page-header">
        <div>
          <PageTitle icon="history">{t('journal.title')}</PageTitle>
          <p className="muted">{t('journal.lead')}</p>
        </div>
        {canExport ? (
          <div className="page-header-actions">
            <button
              type="button"
              className="tonal"
              onClick={() => void exportCsv()}
              disabled={exportBusy}
            >
              <Icon name="download" size={20} aria-hidden />
              {t('journal.exportCsv')}
            </button>
          </div>
        ) : null}
      </header>
      {exportTruncatedWarning ? (
        <p className="hint" role="status">
          {exportTruncatedWarning}
        </p>
      ) : null}
      {exportError ? (
        <p className="alert" role="alert">
          {exportError}
        </p>
      ) : null}
      <InfiniteList
        fetchPage={fetchPage}
        filterKey={serializeJournalFilters(committedFilters)}
        filterBar={
          <JournalFilters
            value={draftFilters}
            onChange={setDraftFilters}
            onCommittedChange={setCommittedFilters}
          />
        }
        getItemKey={(item) => item.id}
        renderItem={(item) => (
          <JournalEventRow item={item} onOpenDetails={() => setDetailsItem(item)} />
        )}
        labels={{
          search: t('journal.search'),
          empty: t('journal.empty'),
          error: t('list.error'),
          loading: t('list.loading'),
          retry: t('list.retry'),
        }}
      />
      <JournalEventDetailsModal item={detailsItem} onClose={() => setDetailsItem(null)} />
    </section>
  );
}
