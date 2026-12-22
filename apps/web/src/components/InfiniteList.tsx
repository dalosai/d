import { useCallback, useEffect, useState, type ReactNode, type ReactElement } from 'react';
import type { CursorPage } from '@cryptoarm/contracts';
import { useInfiniteCursor } from '../hooks/useInfiniteCursor';
import { Icon } from './Icon';

/** Quiet period before a new search string resets the cursor and reloads. */
export const SEARCH_DEBOUNCE_MS = 300;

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
 * scrolls into view. The search field updates immediately, and the cursor
 * resets only after the query has been quiet for {@link SEARCH_DEBOUNCE_MS}.
 */
export function InfiniteList<T>({
  fetchPage,
  getItemKey,
  renderItem,
  labels,
  filterKey,
  filterBar,
}: {
  fetchPage: (args: FetchArgs) => Promise<CursorPage<T>>;
  getItemKey: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  labels: InfiniteListLabels;
  /** When set, resets the cursor instead of the built-in search field. */
  filterKey?: string;
  /** Renders in place of the default search input (use with `filterKey`). */
  filterBar?: ReactElement;
}) {
  const [q, setQ] = useState('');
  const [committedQ, setCommittedQ] = useState('');

  useEffect(() => {
    const timer = window.setTimeout(() => setCommittedQ(q), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [q]);

  const activeQueryKey = filterKey ?? committedQ;
  const searchQuery = filterKey === undefined ? committedQ : '';

  const loadPage = useCallback(
    (args: { cursor: string | null; limit: number; signal: AbortSignal }) =>
      fetchPage({ ...args, q: searchQuery }),
    [fetchPage, searchQuery],
  );
  const list = useInfiniteCursor({ queryKey: activeQueryKey, fetchPage: loadPage });

  return (
    <div className="infinite">
      {filterBar ?? (
        <label>
          {labels.search}
          <span className="input-with-icon">
            <Icon name="search" size={20} className="input-icon" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(event) => setQ(event.target.value)}
              autoComplete="off"
            />
          </span>
        </label>
      )}
      {list.loading && list.items.length === 0 ? <ListSkeleton /> : null}
      {list.loading ? (
        <p className="sr-only" role="status">
          {labels.loading}
        </p>
      ) : null}
      {list.error ? (
        <div className="alert" role="alert">
          <p>{labels.error}</p>
          <button type="button" className="tonal btn--compact" onClick={list.retry}>
            <Icon name="refresh" size={18} aria-hidden />
            {labels.retry}
          </button>
        </div>
      ) : null}
      {!list.loading && !list.error && list.items.length === 0 ? (
        <div className="empty-state">
          <Icon name="inbox" size={40} aria-hidden />
          <p>{labels.empty}</p>
        </div>
      ) : null}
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
