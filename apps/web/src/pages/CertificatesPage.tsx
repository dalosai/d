import type { StoredCertificate } from '@cryptoarm/contracts';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchCursorPage } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { CertificateCard } from '../components/CertificateCard';
import {
  CertificateListFiltersBar,
  emptyCertificateListFilters,
  serializeCertificateListFilters,
  type CertificateListFilters,
} from '../components/CertificateListFilters';
import { CertificateImportForm } from '../components/CertificateImportForm';
import { InfiniteList } from '../components/InfiniteList';
import { PageTitle } from '../components/PageTitle';

export function CertificatesPage() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [listKey, setListKey] = useState(0);
  const [draftFilters, setDraftFilters] = useState<CertificateListFilters>(
    emptyCertificateListFilters,
  );
  const [committedFilters, setCommittedFilters] = useState<CertificateListFilters>(
    emptyCertificateListFilters,
  );

  const fetchPage = useCallback(
    (args: { cursor: string | null; limit: number; q: string; signal: AbortSignal }) =>
      fetchCursorPage<StoredCertificate>('/api/certificates', {
        cursor: args.cursor,
        limit: args.limit,
        q: committedFilters.q,
        params: { store: committedFilters.store || undefined },
        token,
        signal: args.signal,
      }),
    [committedFilters, token],
  );

  const refreshList = useCallback(() => {
    setListKey((value) => value + 1);
  }, []);

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }

  return (
    <section>
      <header className="page-header">
        <div>
          <PageTitle icon="workspace_premium">{t('certificates.title')}</PageTitle>
          <p className="muted">{t('certificates.lead')}</p>
        </div>
      </header>
      <CertificateImportForm role={user.role} token={token} onImported={refreshList} />
      <InfiniteList
        key={listKey}
        fetchPage={fetchPage}
        filterKey={serializeCertificateListFilters(committedFilters)}
        filterBar={
          <CertificateListFiltersBar
            value={draftFilters}
            onChange={setDraftFilters}
            onCommittedChange={setCommittedFilters}
          />
        }
        getItemKey={(item) => `${item.store}:${item.thumbprintSha1}`}
        renderItem={(item) => (
          <CertificateCard
            certificate={item}
            role={user.role}
            token={token}
            onChanged={refreshList}
          />
        )}
        labels={{
          search: t('certificates.search'),
          empty: t('certificates.empty'),
          error: t('list.error'),
          loading: t('list.loading'),
          retry: t('list.retry'),
        }}
      />
    </section>
  );
}
