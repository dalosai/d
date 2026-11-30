import { useCallback, useEffect, useRef, useState } from 'react';
import type { CursorPage } from '@cryptoarm/contracts';

interface Options<T> {
  queryKey: string;
  fetchPage: (args: {
    cursor: string | null;
    limit: number;
    signal: AbortSignal;
  }) => Promise<CursorPage<T>>;
  limit?: number;
}

/**
 * Cursor list: the first request sends no cursor, the next request sends
 * `nextCursor`, and a new `queryKey` drops the previous cursor and items.
 */
export function useInfiniteCursor<T>({ queryKey, fetchPage, limit = 50 }: Options<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const cursorRef = useRef<string | null>(null);
  const hasMoreRef = useRef(true);
  const loadingRef = useRef(false);
  const generationRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const load = useCallback(
    async (reset: boolean) => {
      if (loadingRef.current) {
        return;
      }
      if (!reset && !hasMoreRef.current) {
        return;
      }
      const generation = generationRef.current;
      loadingRef.current = true;
      setLoading(true);
      setError(null);
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      try {
        const page = await fetchRef.current({
          cursor: reset ? null : cursorRef.current,
          limit,
          signal: controller.signal,
        });
        if (generation !== generationRef.current) {
          return;
        }
        setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
        cursorRef.current = page.nextCursor;
        hasMoreRef.current = page.nextCursor !== null;
        setHasMore(page.nextCursor !== null);
      } catch (caught) {
        if (generation !== generationRef.current) {
          return;
        }
        if ((caught as Error).name === 'AbortError') {
          return;
        }
        setError((caught as Error).message || 'error');
      } finally {
        if (generation === generationRef.current) {
          loadingRef.current = false;
          setLoading(false);
        }
      }
    },
    [limit],
  );

  useEffect(() => {
    cursorRef.current = null;
    hasMoreRef.current = true;
    loadingRef.current = false;
    setItems([]);
    setHasMore(true);
    setError(null);
    void load(true);
    return () => {
      generationRef.current += 1;
      loadingRef.current = false;
      abortRef.current?.abort();
    };
  }, [queryKey, load]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node || !hasMore || error) {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        void load(false);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [load, hasMore, error, items.length]);

  const retry = useCallback(() => {
    void load(items.length === 0);
  }, [load, items.length]);

  return { items, loading, error, hasMore, sentinelRef, retry };
}
