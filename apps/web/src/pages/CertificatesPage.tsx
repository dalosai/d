import { useCallback } from 'react';
import type { ManagedCertificate } from '@cryptoarm/contracts';
import { useTranslation } from 'react-i18next';
import { fetchCursorPage } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { InfiniteList } from '../components/InfiniteList';

export function CertificatesPage() {
  const { t } = useTranslation();
  const { token } = useAuth();
  const fetchPage = useCallback(
    (args: { cursor: string | null; limit: number; q: string; signal: AbortSignal }) =>
      fetchCursorPage<ManagedCertificate>('/api/certificates', { ...args, token }),
    [token],
  );

  return (
    <section>
      <h1>{t('certificates.title')}</h1>
      <p className="muted">{t('certificates.lead')}</p>
      <InfiniteList
        fetchPage={fetchPage}
        getItemKey={(item) => item.thumbprintSha1 || item.serial}
        renderItem={(item) => (
          <article className="resource">
            <strong>{item.subject}</strong>
            <span className="hint">
              {item.store} · {item.serial}
            </span>
            <span className="hint">{item.notAfter}</span>
          </article>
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
