import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { JOURNAL_FILTER_DEBOUNCE_MS } from '../components/JournalFilters';
import { JournalPage } from './JournalPage';

const authRole = vi.hoisted(() => ({ role: 'ADMIN' as 'ADMIN' | 'OPERATOR' }));

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    token: 'token',
    user: { id: '1', email: 'admin@example.com', role: authRole.role },
    ready: true,
    login: async () => {},
    logout: async () => {},
    completeOidc: async () => {},
  }),
}));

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

const loginEvent = {
  id: 'e1',
  occurredAt: '2026-01-15T10:00:00.000Z',
  actorUserId: '1',
  actorEmail: 'admin@example.com',
  action: 'auth.login',
  objectType: null,
  objectId: null,
  ip: null,
  userAgent: null,
  metadata: {},
};

const serverSignEvent = {
  id: 'e-server-sign',
  occurredAt: '2026-02-01T12:00:00.000Z',
  actorUserId: null,
  actorEmail: null,
  action: 'server.sign',
  objectType: 'server.event',
  objectId: 'evt-sign-1',
  ip: '203.0.113.44',
  userAgent: 'DemoClient/1.0',
  metadata: {
    source: 'server',
    kind: 'sign',
    message: 'Signed',
    serverOccurredAt: '2026-02-01T12:00:00.000Z',
    method: 'POST',
    path: '/api/v1/sign',
    statusCode: 200,
    durationMs: 120,
    request: { format: 'pades' },
    response: { valid: true },
    error: null,
  },
};

describe('JournalPage', () => {
  beforeEach(async () => {
    authRole.role = 'ADMIN';
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    await i18n.changeLanguage('ru');
  });

  it('loads audit events and applies the action filter to the API request', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const importEvent = {
      id: 'e2',
      occurredAt: '2026-01-16T10:00:00.000Z',
      actorUserId: '1',
      actorEmail: 'operator@example.com',
      action: 'certificate.import',
      objectType: 'certificate',
      objectId: 'cert-1',
      metadata: {},
      ip: null,
      userAgent: null,
    };
    const fetchMock = vi.fn(async (input: RequestInfo, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/export')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['id,action\n'], { type: 'text/csv' }),
        };
      }
      const items = url.includes('action=certificate.import') ? [importEvent] : [loginEvent];
      return {
        ok: true,
        status: 200,
        json: async () => ({ items, nextCursor: null }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    expect(await screen.findByText('auth.login')).toBeInTheDocument();
    const firstUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(firstUrl).toContain('/api/audit-events');
    expect(firstUrl).toContain('limit=50');
    const init = fetchMock.mock.calls[0]?.[1] as RequestInit | undefined;
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');

    await user.type(screen.getByRole('searchbox', { name: 'Фильтр' }), 'certificate.import');
    await vi.advanceTimersByTimeAsync(JOURNAL_FILTER_DEBOUNCE_MS);
    await waitFor(() => {
      expect(screen.getByText('certificate.import')).toBeInTheDocument();
    });
    const filtered = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .find((url) => url.includes('action=certificate.import') && !url.includes('export'));
    expect(filtered).toBeDefined();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('restarts the list from the first page when filters change', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    vi.stubGlobal('IntersectionObserver', IntersectingObserver);
    const pageTwoEvent = {
      ...loginEvent,
      id: 'e-page-2',
      action: 'settings.read',
    };
    const fetchMock = vi.fn(async (input: RequestInfo, _init?: RequestInit) => {
      const url = String(input);
      const cursor = new URL(url, 'http://localhost').searchParams.get('cursor');
      const action = new URL(url, 'http://localhost').searchParams.get('action');
      if (action === 'certificate.import') {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            items: [{ ...loginEvent, id: 'e-import', action: 'certificate.import' }],
            nextCursor: null,
          }),
        };
      }
      if (cursor === 'cursor-2') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ items: [pageTwoEvent], nextCursor: null }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [loginEvent], nextCursor: 'cursor-2' }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    expect(await screen.findByText('auth.login')).toBeInTheDocument();
    expect(await screen.findByText('settings.read')).toBeInTheDocument();
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('cursor=cursor-2'))).toBe(
      true,
    );

    await user.type(screen.getByRole('searchbox', { name: 'Фильтр' }), 'certificate.import');
    await vi.advanceTimersByTimeAsync(JOURNAL_FILTER_DEBOUNCE_MS);
    await waitFor(() => {
      expect(screen.getByText('certificate.import')).toBeInTheDocument();
    });
    expect(screen.queryByText('settings.read')).not.toBeInTheDocument();

    const filterCalls = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .filter((url) => url.includes('action=certificate.import'));
    expect(filterCalls.length).toBeGreaterThan(0);
    expect(filterCalls.every((url) => !url.includes('cursor='))).toBe(true);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('hides CSV export for an operator', async () => {
    authRole.role = 'OPERATOR';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ items: [loginEvent], nextCursor: null }),
      })),
    );

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    await screen.findByText('auth.login');
    expect(screen.queryByRole('button', { name: 'Экспорт CSV' })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('exports CSV using committed filters after debounce', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const fetchMock = vi.fn(async (input: RequestInfo, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/export')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['id,action\n'], { type: 'text/csv' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [loginEvent], nextCursor: null }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
    });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    await screen.findByText('auth.login');
    await user.type(screen.getByRole('searchbox', { name: 'Фильтр' }), 'auth.login');
    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    let exportUrl = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .find((u) => u.includes('/export'));
    expect(exportUrl).toBeDefined();
    expect(exportUrl).not.toContain('action=auth.login');

    await vi.advanceTimersByTimeAsync(JOURNAL_FILTER_DEBOUNCE_MS);
    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    exportUrl = fetchMock.mock.calls
      .map((call) => String(call[0]))
      .find((u) => u.includes('action=auth.login'));
    expect(exportUrl).toBeDefined();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('downloads CSV for an administrator', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/export')) {
        return {
          ok: true,
          status: 200,
          blob: async () => new Blob(['id,action\n'], { type: 'text/csv' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [loginEvent], nextCursor: null }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    const createObjectURL = vi.fn(() => 'blob:mock');
    const revokeObjectURL = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectURL, configurable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectURL, configurable: true });
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    await screen.findByRole('heading', { name: 'Журнал' });
    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/export'))).toBe(true);
    });
    expect(createObjectURL).toHaveBeenCalled();
    expect(click).toHaveBeenCalled();
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it('shows a warning when the export response is truncated', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes('/export')) {
        return {
          ok: true,
          status: 200,
          headers: new Headers({
            'X-Export-Truncated': 'true',
            'X-Export-Limit': '10000',
          }),
          blob: async () => new Blob(['id,action\n'], { type: 'text/csv' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ items: [loginEvent], nextCursor: null }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn(() => 'blob:mock'),
      configurable: true,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
    });

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    await screen.findByRole('heading', { name: 'Журнал' });
    await user.click(screen.getByRole('button', { name: 'Экспорт CSV' }));
    expect(
      await screen.findByText(/В выгрузку попали не все записи: лимит — 10000 строк/),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('opens the journal details modal and closes it with Escape', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({ items: [serverSignEvent], nextCursor: null }),
      })),
    );
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: vi.fn().mockResolvedValue(undefined) },
    });

    render(
      <I18nextProvider i18n={i18n}>
        <JournalPage />
      </I18nextProvider>,
    );

    await screen.findByText('server.sign');
    await user.click(screen.getByRole('button', { name: 'Подробнее' }));
    const dialog = screen.getByRole('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveTextContent('203.0.113.44');
    expect(dialog).toHaveTextContent('DemoClient/1.0');
    expect(dialog).toHaveTextContent('pades');
    expect(dialog).toHaveTextContent('"valid": true');

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    vi.unstubAllGlobals();
  });
});
