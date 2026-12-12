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

const loginEvent = {
  id: 'e1',
  occurredAt: '2026-01-15T10:00:00.000Z',
  actorUserId: '1',
  actorEmail: 'admin@example.com',
  action: 'auth.login',
  objectType: null,
  objectId: null,
  metadata: {},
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
});
