import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchCursorPage } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { InfiniteList } from '../components/InfiniteList';

/** Row shape the journal list can render. The API still returns an empty page. */
export interface JournalEntry {
  id: string;
  action: string;
  actor?: string | null;
  createdAt?: string;
  objectType?: string | null;
}

export function JournalPage() {
  const { t } = useTranslation();
  const { token } = useAuth();
  const fetchPage = useCallback(
    (args: { cursor: string | null; limit: number; q: string; signal: AbortSignal }) =>
      fetchCursorPage<JournalEntry>('/api/audit-events', { ...args, token }),
    [token],
  );

  return (
    <section>
      <h1>{t('journal.title')}</h1>
      <p className="muted">{t('journal.lead')}</p>
      <InfiniteList
        fetchPage={fetchPage}
        getItemKey={(item) => item.id}
        renderItem={(item) => (
          <article className="resource">
            <strong>{item.action}</strong>
            <span className="hint">
              {[item.actor, item.objectType, item.createdAt].filter(Boolean).join(' · ')}
            </span>
          </article>
        )}
        labels={{
          search: t('journal.search'),
          empty: t('journal.empty'),
          error: t('list.error'),
          loading: t('list.loading'),
          retry: t('list.retry'),
        }}
      />
    </section>
  );
}
