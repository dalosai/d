import type { StoredCertificate } from '@cryptoarm/contracts';
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError, fetchCursorPage } from '../api/client';
import { certificatesApi } from '../api/certificatesApi';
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
import { Icon } from '../components/Icon';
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
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);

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

  const syncFromServer = async () => {
    setSyncBusy(true);
    setSyncError(null);
    try {
      await certificatesApi.sync({ token });
      refreshList();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setSyncError(caught.message || t('certificates.syncFailed'));
      } else {
        setSyncError(t('certificates.syncFailed'));
      }
    } finally {
      setSyncBusy(false);
    }
  };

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
        <div className="page-header-actions">
          <button
            type="button"
            className="tonal"
            onClick={() => void syncFromServer()}
            disabled={syncBusy}
          >
            <Icon name="refresh" size={20} aria-hidden />
            {syncBusy ? t('certificates.syncing') : t('certificates.refresh')}
          </button>
        </div>
      </header>
      {syncError ? (
        <p className="alert" role="alert">
          {syncError}
        </p>
      ) : null}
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
