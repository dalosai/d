import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { CertificatesPage } from './CertificatesPage';

const authRole = vi.hoisted(() => ({ role: 'ADMIN' as 'ADMIN' | 'OPERATOR' }));

vi.mock('../auth/AuthProvider', () => ({
  useAuth: () => ({
    token: 'token',
    user: { id: '1', email: 'admin@example.com', role: authRole.role },
    login: async () => {},
    logout: () => {},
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

const certificate = {
  store: 'ROOT',
  subject: 'CN=Root',
  issuer: 'CN=Root',
  serial: '10',
  thumbprintSha1: 'aa',
  thumbprintSha256: 'bb',
  signatureAlgorithmOid: '1.2.3',
  notBefore: '2020-01-01T00:00:00.000Z',
  notAfter: '2030-01-01T00:00:00.000Z',
  keyUsage: [],
  hasPrivateKey: false,
  status: 'valid' as const,
  revokedAt: null,
};

describe('CertificatesPage', () => {
  beforeEach(async () => {
    authRole.role = 'ADMIN';
    vi.stubGlobal('IntersectionObserver', IdleObserver);
    await i18n.changeLanguage('ru');
  });

  it('loads a cursor page from the API and searches without a page number', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async (input: RequestInfo, _init?: RequestInit) => {
      const url = String(input);
      const items = url.includes('q=') ? [] : [certificate];
      return {
        ok: true,
        status: 200,
        statusText: 'OK',
        json: async () => ({ items, nextCursor: null }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <CertificatesPage />
      </I18nextProvider>,
    );

    expect(await screen.findByText('CN=Root')).toBeInTheDocument();
    const storeFilter = screen.getByRole('combobox', { name: 'Фильтр по хранилищу' });
    await user.selectOptions(storeFilter, 'ROOT');
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(urls.some((url) => url.includes('store=ROOT') && !url.includes('cursor='))).toBe(true);
    });

    const firstUrl = String(fetchMock.mock.calls[0]?.[0]);
    expect(firstUrl).toContain('/api/certificates');
    expect(firstUrl).toContain('limit=50');
    expect(firstUrl).not.toContain('page=');
    expect(firstUrl).not.toContain('cursor=');
    const init = fetchMock.mock.calls[0]?.[1];
    expect(init).toBeDefined();
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token');

    await user.type(screen.getByRole('searchbox', { name: 'Поиск' }), 'abc');
    await waitFor(() => {
      const urls = fetchMock.mock.calls.map((call) => String(call[0]));
      expect(
        urls.some(
          (url) => url.includes('q=abc') && !url.includes('cursor=') && !url.includes('page='),
        ),
      ).toBe(true);
    });
    vi.unstubAllGlobals();
  });

  it('hides delete and revoke actions for an operator', async () => {
    authRole.role = 'OPERATOR';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      status: 200,
      statusText: 'OK',
      json: async () => ({ items: [certificate], nextCursor: null }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <CertificatesPage />
      </I18nextProvider>,
    );

    expect(await screen.findByText('CN=Root')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Подробнее' }));
    expect(screen.getByRole('button', { name: 'Экспорт' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отозвать' })).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Импорт сертификата' })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
