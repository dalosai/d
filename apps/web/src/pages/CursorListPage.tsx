import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { fetchCursorPage } from '../api/client';
import { useAuth } from '../auth/AuthProvider';
import { useInfiniteCursor } from '../hooks/useInfiniteCursor';

export function CursorListPage({
  titleKey,
  leadKey,
  emptyKey,
  searchKey,
  path,
}: {
  titleKey: string;
  leadKey: string;
  emptyKey: string;
  searchKey: string;
  path: string;
}) {
  const { t } = useTranslation();
  const { token } = useAuth();
  const [q, setQ] = useState('');
  const queryKey = `${path}?q=${q}`;
  const fetchPage = useMemo(
    () =>
      (args: { cursor: string | null; limit: number; signal: AbortSignal }) =>
        fetchCursorPage<never>(path, { ...args, q, token }),
    [path, q, token],
  );
  const list = useInfiniteCursor({ queryKey, fetchPage });

  return (
    <section>
      <h1>{t(titleKey)}</h1>
      <p className="muted">{t(leadKey)}</p>
      <label>
        {t(searchKey)}
        <input value={q} onChange={(event) => setQ(event.target.value)} />
      </label>
      {list.items.length === 0 && !list.loading && !list.error ? <p>{t(emptyKey)}</p> : null}
      {list.error ? (
        <p className="alert" role="alert">
          {t('list.error')}
        </p>
      ) : null}
      {list.loading ? <p>{t('list.loading')}</p> : null}
      <div ref={list.sentinelRef} />
    </section>
  );
}
