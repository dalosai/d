import { render, screen } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { CursorPage } from '@cryptoarm/contracts';
import { useInfiniteCursor } from './useInfiniteCursor';

class IdleObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
  takeRecords() {
    return [];
  }
}

class IntersectingObserver {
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
  queryKey,
  fetchPage,
}: {
  queryKey: string;
  fetchPage: (args: {
    cursor: string | null;
    limit: number;
    signal: AbortSignal;
  }) => Promise<CursorPage<{ id: string }>>;
}) {
  const list = useInfiniteCursor({ queryKey, fetchPage });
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
  it('appends the next cursor page and keeps the first page', async () => {
    vi.stubGlobal('IntersectionObserver', IntersectingObserver);
    const fetchPage = vi.fn(async ({ cursor }: { cursor: string | null }) => {
      if (!cursor) {
        return { items: [{ id: 'a' }], nextCursor: 'c2' };
      }
      return { items: [{ id: 'b' }], nextCursor: null };
    });
    render(<Probe queryKey="same" fetchPage={fetchPage} />);
    expect(await screen.findByText('b')).toBeInTheDocument();
    expect(screen.getByText('a')).toBeInTheDocument();
    expect(fetchPage).toHaveBeenCalledTimes(2);
    expect(fetchPage.mock.calls[0]?.[0].cursor).toBeNull();
    expect(fetchPage.mock.calls[1]?.[0].cursor).toBe('c2');
    vi.unstubAllGlobals();
  });

  it('drops the cursor and replaces items when the query changes', async () => {
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    const fetchPage = vi.fn(async ({ cursor }: { cursor: string | null }) => {
      if (cursor) {
        return { items: [{ id: 'stale-page' }], nextCursor: null };
      }
      return { items: [{ id: 'first' }], nextCursor: 'c2' };
    });
    const { rerender } = render(<Probe queryKey="" fetchPage={fetchPage} />);
    expect(await screen.findByText('first')).toBeInTheDocument();

    fetchPage.mockImplementation(async ({ cursor }: { cursor: string | null }) => {
      if (cursor) {
        return { items: [{ id: 'stale-page' }], nextCursor: null };
      }
      return { items: [{ id: 'matched' }], nextCursor: null };
    });
    rerender(<Probe queryKey="cert" fetchPage={fetchPage} />);

    expect(await screen.findByText('matched')).toBeInTheDocument();
    expect(screen.queryByText('first')).not.toBeInTheDocument();
    expect(screen.queryByText('stale-page')).not.toBeInTheDocument();
    const cursors = fetchPage.mock.calls.map((call) => call[0].cursor);
    expect(cursors).not.toContain('c2');
    expect(cursors.filter((cursor) => cursor === null).length).toBeGreaterThanOrEqual(2);
    vi.unstubAllGlobals();
  });

  it('does not duplicate a page when the effect runs twice', async () => {
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    let n = 0;
    const fetchPage = vi.fn(async () => {
      n += 1;
      return { items: [{ id: `row-${n}` }], nextCursor: null };
    });
    render(
      <StrictMode>
        <Probe queryKey="once" fetchPage={fetchPage} />
      </StrictMode>,
    );
    expect(await screen.findByRole('listitem')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    vi.unstubAllGlobals();
  });
});
