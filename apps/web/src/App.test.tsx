import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { i18n } from './i18n';
import { chooseTheme } from './test/localeThemeMenu';
import { ThemeProvider } from './theme/ThemeProvider';

const auth = vi.hoisted(() => ({
  role: 'ADMIN' as 'ADMIN' | 'OPERATOR',
  logout: vi.fn(),
}));

vi.mock('./auth/AuthProvider', () => ({
  useAuth: () => ({
    token: 'token',
    user: { id: '1', email: 'admin@example.com', role: auth.role },
    ready: true,
    login: async () => {},
    completeOidc: async () => {},
    logout: auth.logout,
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

function renderApp(path: string) {
  return render(
    <I18nextProvider i18n={i18n}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </ThemeProvider>
    </I18nextProvider>,
  );
}

describe('app shell', () => {
  beforeEach(async () => {
    auth.role = 'ADMIN';
    auth.logout.mockClear();
    localStorage.clear();
    document.documentElement.dataset.theme = 'light';
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url.includes('/api/stats')) {
          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            json: async () => ({
              generatedAt: new Date().toISOString(),
              certificates: {
                total: 0,
                byStore: { ROOT: 0, CA: 0, MY: 0 },
                expiringWithin30Days: 0,
                expired: 0,
                revoked: 0,
              },
              journal: { last24Hours: 0, last7Days: 0 },
              recentEvents: [],
            }),
          };
        }
        if (url.includes('/api/settings') && !url.includes('/history')) {
          return {
            ok: true,
            status: 200,
            statusText: 'OK',
            json: async () => ({ revision: 0, items: [] }),
          };
        }
        return {
          ok: true,
          status: 200,
          statusText: 'OK',
          json: async () => ({ items: [], nextCursor: null }),
        };
      }),
    );
    await i18n.changeLanguage('ru');
  });

  it('navigates certificates, settings, journal and users, and switches language and theme', async () => {
    const user = userEvent.setup();
    renderApp('/dashboard');

    const nav = screen.getByRole('navigation', { name: 'Разделы' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Дашборд' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Сертификаты' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Настройки' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Журнал' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Пользователи' })).toBeInTheDocument();
    expect(await screen.findByRole('heading', { name: 'Дашборд' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Сертификаты' }));
    expect(await screen.findByText('Сертификатов пока нет')).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Настройки' }));
    expect(screen.getByRole('heading', { name: 'Настройки' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Журнал' }));
    expect(await screen.findByText('Событий пока нет')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /страница|next|далее/i })).not.toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Пользователи' }));
    expect(screen.getByRole('heading', { name: 'Пользователи' })).toBeInTheDocument();

    await user.click(screen.getByRole('link', { name: 'Профиль' }));
    await user.selectOptions(screen.getByLabelText('Язык'), 'en');
    expect(document.documentElement.lang).toBe('en');
    expect(screen.getByRole('link', { name: 'Dashboard' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Certificates' })).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Sections' })).toBeInTheDocument();
    expect(localStorage.getItem('lang')).toBe('en');

    await chooseTheme(user, 'Theme', 'Dark theme');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(localStorage.getItem('theme')).toBe('dark');

    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(auth.logout).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });

  it('hides users from an operator and refuses a direct visit', async () => {
    auth.role = 'OPERATOR';
    const { unmount } = renderApp('/dashboard');
    expect(screen.queryByRole('link', { name: 'Пользователи' })).not.toBeInTheDocument();
    expect(screen.getByText('Оператор')).toBeInTheDocument();
    unmount();

    renderApp('/users');
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Недостаточно прав для просмотра пользователей',
    );
    expect(screen.queryByRole('heading', { name: 'Пользователи' })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
