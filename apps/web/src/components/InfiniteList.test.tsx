import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CursorPage } from '@cryptoarm/contracts';
import { InfiniteList } from './InfiniteList';

const labels = {
  search: 'Поиск',
  empty: 'Пусто',
  error: 'Не удалось загрузить список',
  loading: 'Загрузка…',
  retry: 'Повторить',
};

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

function renderList(
  fetchPage: (args: {
    cursor: string | null;
    limit: number;
    q: string;
    signal: AbortSignal;
  }) => Promise<CursorPage<{ id: string }>>,
) {
  return render(
    <InfiniteList
      fetchPage={fetchPage}
      getItemKey={(item) => item.id}
      renderItem={(item) => item.id}
      labels={labels}
    />,
  );
}

describe('InfiniteList', () => {
  it('appends the second page and does not render page numbers', async () => {
    vi.stubGlobal('IntersectionObserver', IntersectingObserver);
    const fetchPage = vi.fn(
      async ({ cursor }: { cursor: string | null }): Promise<CursorPage<{ id: string }>> => {
        if (!cursor) {
          return { items: [{ id: 'alpha' }], nextCursor: 'cursor-2' };
        }
        return { items: [{ id: 'beta' }], nextCursor: null };
      },
    );
    renderList(fetchPage);
    expect(await screen.findByText('beta')).toBeInTheDocument();
    expect(screen.getByText('alpha')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(fetchPage.mock.calls[1]?.[0].cursor).toBe('cursor-2');
    expect(
      screen.queryByRole('navigation', { name: /pagination|страницы/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /next|prev|далее|назад|страница/i }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/страница \d|page \d/i)).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('resets the cursor when the search string changes', async () => {
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    const user = userEvent.setup();
    const fetchPage = vi.fn(
      async ({
        cursor,
        q,
      }: {
        cursor: string | null;
        q: string;
      }): Promise<CursorPage<{ id: string }>> => {
        if (cursor) {
          return { items: [{ id: 'should-not-append' }], nextCursor: null };
        }
        if (q === 'z') {
          return { items: [{ id: 'found' }], nextCursor: null };
        }
        return { items: [{ id: 'first' }], nextCursor: 'cursor-2' };
      },
    );
    renderList(fetchPage);
    expect(await screen.findByText('first')).toBeInTheDocument();
    await user.type(screen.getByRole('searchbox', { name: 'Поиск' }), 'z');
    expect(await screen.findByText('found')).toBeInTheDocument();
    expect(screen.queryByText('first')).not.toBeInTheDocument();
    expect(screen.queryByText('should-not-append')).not.toBeInTheDocument();
    const searchCalls = fetchPage.mock.calls.filter((call) => call[0].q === 'z');
    expect(searchCalls.length).toBeGreaterThan(0);
    expect(searchCalls.every((call) => call[0].cursor === null)).toBe(true);
    vi.unstubAllGlobals();
  });

  it('shows an empty state, a loading skeleton, and an error with retry', async () => {
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    const user = userEvent.setup();
    let resolvePage: ((page: CursorPage<{ id: string }>) => void) | undefined;
    const fetchPage = vi.fn(
      (): Promise<CursorPage<{ id: string }>> =>
        new Promise((resolve) => {
          resolvePage = resolve;
        }),
    );
    const { container, unmount } = renderList(fetchPage);
    expect(screen.getByRole('status')).toHaveTextContent('Загрузка…');
    expect(container.querySelector('.skeleton')).toBeInTheDocument();
    resolvePage?.({ items: [], nextCursor: null });
    expect(await screen.findByText('Пусто')).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).not.toBeInTheDocument();
    unmount();

    const failing = vi
      .fn<() => Promise<CursorPage<{ id: string }>>>()
      .mockRejectedValueOnce(new Error('down'))
      .mockResolvedValueOnce({ items: [{ id: 'after-retry' }], nextCursor: null });
    renderList(failing);
    expect(await screen.findByRole('alert')).toHaveTextContent('Не удалось загрузить список');
    expect(screen.queryByText('Пусто')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('after-retry')).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
