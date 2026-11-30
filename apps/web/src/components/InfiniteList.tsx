import { useCallback, useState, type ReactNode } from 'react';
import type { CursorPage } from '@cryptoarm/contracts';
import { useInfiniteCursor } from '../hooks/useInfiniteCursor';

export interface InfiniteListLabels {
  search: string;
  empty: string;
  error: string;
  loading: string;
  retry: string;
}

interface FetchArgs {
  cursor: string | null;
  limit: number;
  q: string;
  signal: AbortSignal;
}

/**
 * Shared cursor list for certificates and the journal.
 * There is no page chrome: the next cursor is requested when the sentinel
 * scrolls into view, and editing the search starts again from the first page.
 */
export function InfiniteList<T>({
  fetchPage,
  getItemKey,
  renderItem,
  labels,
}: {
  fetchPage: (args: FetchArgs) => Promise<CursorPage<T>>;
  getItemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  labels: InfiniteListLabels;
}) {
  const [q, setQ] = useState('');
  const loadPage = useCallback(
    (args: { cursor: string | null; limit: number; signal: AbortSignal }) =>
      fetchPage({ ...args, q }),
    [fetchPage, q],
  );
  const list = useInfiniteCursor({ queryKey: q, fetchPage: loadPage });

  return (
    <div className="infinite">
      <label>
        {labels.search}
        <input
          type="search"
          value={q}
          onChange={(event) => setQ(event.target.value)}
          autoComplete="off"
        />
      </label>
      {list.loading && list.items.length === 0 ? <ListSkeleton /> : null}
      {list.loading ? (
        <p className="sr-only" role="status">
          {labels.loading}
        </p>
      ) : null}
      {list.error ? (
        <div className="alert" role="alert">
          <p>{labels.error}</p>
          <button type="button" onClick={list.retry}>
            {labels.retry}
          </button>
        </div>
      ) : null}
      {!list.loading && !list.error && list.items.length === 0 ? <p>{labels.empty}</p> : null}
      <ul className="list">
        {list.items.map((item) => (
          <li key={getItemKey(item)} className="list-row">
            {renderItem(item)}
          </li>
        ))}
      </ul>
      {list.loading && list.items.length > 0 ? <ListSkeleton rows={1} /> : null}
      <div ref={list.sentinelRef} className="sentinel" />
    </div>
  );
}

function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="skeleton" aria-hidden="true">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="skeleton-row" />
      ))}
    </div>
  );
}
