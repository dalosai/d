import type React from 'react';
import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { ThemeProvider } from '../theme/ThemeProvider';
import { LoginPage } from './LoginPage';

function renderLogin(ui: React.ReactElement) {
  return render(
    <ThemeProvider>
      <I18nextProvider i18n={i18n}>{ui}</I18nextProvider>
    </ThemeProvider>,
  );
}

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    token: null,
    user: null,
    ready: true,
    login: async () => {},
    completeOidc: async () => {},
    logout: async () => {},
  }),
}));

describe('LoginPage', () => {
  const fetchMock = vi.fn();

  beforeEach(async () => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    await i18n.changeLanguage('ru');
  });

  it('explains when CryptoARM ID is not configured', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ local: true, oidc: false }),
    });

    renderLogin(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(await screen.findByText('Провайдер не настроен')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Войти через КриптоАРМ ID' })).toBeDisabled();
    vi.unstubAllGlobals();
  });

  it('links to OIDC start when the provider is enabled', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ local: true, oidc: true }),
    });

    renderLogin(
      <MemoryRouter>
        <LoginPage />
      </MemoryRouter>,
    );

    const link = await screen.findByRole('link', { name: 'Войти через КриптоАРМ ID' });
    expect(link).toHaveAttribute('href', '/api/auth/oidc/start');
    vi.unstubAllGlobals();
  });

  it('shows an OIDC error from the query string in the interface language', async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ local: true, oidc: false }),
    });

    renderLogin(
      <MemoryRouter initialEntries={['/login?error=oidc']}>
        <LoginPage />
      </MemoryRouter>,
    );

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Не удалось войти через КриптоАРМ ID',
    );
    vi.unstubAllGlobals();
  });
});
