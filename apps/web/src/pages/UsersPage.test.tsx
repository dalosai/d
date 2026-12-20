import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { UsersPage } from './UsersPage';

const authState = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'OPERATOR',
  userId: 'admin-1',
}));

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    token: 'token',
    user: {
      id: authState.userId,
      email: 'admin@example.com',
      role: authState.role,
    },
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

const otherAdmin = {
  id: 'admin-2',
  email: 'other@example.com',
  role: 'ADMIN' as const,
  disabled: false,
};

const targetOperator = {
  id: 'op-1',
  email: 'target@example.com',
  role: 'OPERATOR' as const,
  disabled: false,
};

describe('UsersPage', () => {
  beforeEach(async () => {
    authState.role = 'ADMIN';
    authState.userId = 'admin-1';
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    await i18n.changeLanguage('ru');
  });

  it('refuses operators at the page level', async () => {
    authState.role = 'OPERATOR';
    render(
      <I18nextProvider i18n={i18n}>
        <UsersPage />
      </I18nextProvider>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Недостаточно прав для просмотра пользователей',
    );
    expect(screen.queryByRole('heading', { name: 'Пользователи' })).not.toBeInTheDocument();
  });

  it('loads users with cursor pagination and demotes another user to operator', async () => {
    vi.stubGlobal('IntersectionObserver', IntersectingObserver);
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (_input: RequestInfo, init?: RequestInit) => {
      if (init?.method === 'PATCH') {
        return {
          ok: true,
          status: 200,
          json: async () => ({ ...otherAdmin, role: 'OPERATOR' }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          items: [otherAdmin, targetOperator],
          nextCursor: null,
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <UsersPage />
      </I18nextProvider>,
    );

    expect(await screen.findByText('other@example.com')).toBeInTheDocument();
    const firstUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(firstUrl).toContain('/api/users');
    expect(firstUrl).toContain('limit=50');
    expect(firstUrl).not.toContain('page=');

    const roleSelect = screen.getAllByLabelText('Роль')[0];
    await user.selectOptions(roleSelect, 'OPERATOR');
    await user.click(screen.getByRole('button', { name: 'Сменить роль' }));

    await waitFor(() => {
      const patchCall = fetchMock.mock.calls.find(
        (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
      );
      expect(patchCall).toBeDefined();
    });
    const patchInit = fetchMock.mock.calls.find(
      (call) => (call[1] as RequestInit | undefined)?.method === 'PATCH',
    )?.[1] as RequestInit;
    expect(String(patchInit.body)).toContain('"role":"OPERATOR"');
    expect(
      String(fetchMock.mock.calls.find((call) => String(call[0]).includes('admin-2'))?.[0]),
    ).toContain('admin-2');
    vi.unstubAllGlobals();
  });
});
