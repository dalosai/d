import { render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CursorPage } from '@cryptoarm/contracts';
import { useInfiniteCursor } from './useInfiniteCursor';

class FakeObserver {
  constructor(private readonly callback: IntersectionObserverCallback) {}
  observe() {
    this.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
}

function Probe({
  fetchPage,
}: {
  fetchPage: (args: {
    cursor: string | null;
    limit: number;
    signal: AbortSignal;
  }) => Promise<CursorPage<{ id: string }>>;
}) {
  const list = useInfiniteCursor({ queryKey: 'probe', fetchPage });
  useEffect(() => {
    (globalThis as { __items?: number }).__items = list.items.length;
  }, [list.items.length]);
  return (
    <div>
      <ul>
        {list.items.map((item) => (
          <li key={item.id}>{item.id}</li>
        ))}
      </ul>
      <div ref={list.sentinelRef} />
    </div>
  );
}

describe('useInfiniteCursor', () => {
  it('loads the next cursor page when the sentinel is visible', async () => {
    vi.stubGlobal('IntersectionObserver', FakeObserver);
    const fetchPage = vi.fn(async ({ cursor }: { cursor: string | null }) => {
      if (!cursor) {
        return { items: [{ id: 'a' }], nextCursor: 'c2' };
      }
      return { items: [{ id: 'b' }], nextCursor: null };
    });
    render(<Probe fetchPage={fetchPage} />);
    expect(await screen.findByText('b')).toBeInTheDocument();
    expect(fetchPage).toHaveBeenCalledTimes(2);
    vi.unstubAllGlobals();
  });
});
