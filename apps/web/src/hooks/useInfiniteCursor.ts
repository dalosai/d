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

export function useInfiniteCursor<T>({ queryKey, fetchPage, limit = 50 }: Options<T>) {
  const [items, setItems] = useState<T[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const lock = useRef(false);
  const stateRef = useRef({ nextCursor, hasMore });
  stateRef.current = { nextCursor, hasMore };
  const fetchRef = useRef(fetchPage);
  fetchRef.current = fetchPage;

  const load = useCallback(
    async (reset: boolean) => {
      if (lock.current) {
        return;
      }
      if (!reset && !stateRef.current.hasMore) {
        return;
      }
      lock.current = true;
      setLoading(true);
      setError(null);
      const controller = new AbortController();
      try {
        const page = await fetchRef.current({
          cursor: reset ? null : stateRef.current.nextCursor,
          limit,
          signal: controller.signal,
        });
        setItems((prev) => (reset ? page.items : [...prev, ...page.items]));
        setNextCursor(page.nextCursor);
        setHasMore(page.nextCursor !== null);
      } catch (caught) {
        if ((caught as Error).name !== 'AbortError') {
          setError((caught as Error).message || 'error');
        }
      } finally {
        lock.current = false;
        setLoading(false);
      }
    },
    [limit],
  );

  useEffect(() => {
    setItems([]);
    setNextCursor(null);
    setHasMore(true);
    void load(true);
  }, [queryKey, load]);

  useEffect(() => {
    const node = sentinelRef.current;
    if (!node) {
      return;
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        void load(false);
      }
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [load, items.length]);

  return { items, loading, error, hasMore, sentinelRef };
}
