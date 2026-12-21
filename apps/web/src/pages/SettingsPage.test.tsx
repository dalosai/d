import { maskSecret } from '@cryptoarm/contracts';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { SettingsPage } from './SettingsPage';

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

function stampSnapshot(value: string, revision = 1) {
  return {
    revision,
    items: [
      { key: 'STAMP_COLOR', value, secret: false },
      {
        key: 'TRUSTED_LICENSE',
        value: maskSecret('hidden-license'),
        secret: true,
      },
    ],
  };
}

function stampHistory() {
  return {
    items: [
      {
        id: 'h1',
        changedAt: '2026-01-01T12:00:00.000Z',
        actorUserId: '1',
        actorEmail: 'admin@example.com',
        key: 'STAMP_COLOR',
        secret: false,
        value: '#112233',
        valueHash: null,
      },
    ],
    nextCursor: null,
  };
}

describe('SettingsPage', () => {
  beforeEach(async () => {
    authRole.role = 'ADMIN';
    await i18n.changeLanguage('ru');
  });

  it('marks TRUSTED_LICENSE as entrypoint and saves STAMP_COLOR with history', async () => {
    const user = userEvent.setup({ delay: null });
    let revision = 0;
    const fetchMock = vi.fn(async (input: RequestInfo, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/api/settings/STAMP_COLOR/history')) {
        return { ok: true, json: async () => stampHistory() };
      }
      if (url.includes('/api/settings') && !url.includes('/history') && !url.includes('/secret')) {
        if (method === 'PATCH') {
          revision += 1;
          return { ok: true, json: async () => stampSnapshot('#aabbcc', revision) };
        }
        return { ok: true, json: async () => stampSnapshot('#4c40d2', revision) };
      }
      if (method === 'PATCH') {
        return {
          ok: false,
          status: 400,
          json: async () => ({ statusCode: 400, message: 'format' }),
        };
      }
      return { ok: true, json: async () => ({ items: [], nextCursor: null }) };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <SettingsPage />
      </I18nextProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /Лицензии/ }));
    const licenseRow = (await screen.findByText('TRUSTED_LICENSE', { selector: 'code' })).closest(
      'article',
    );
    expect(licenseRow).not.toBeNull();
    expect(within(licenseRow!).getByText('entrypoint контейнера')).toBeInTheDocument();

    await user.click(await screen.findByRole('button', { name: /Визуальный штамп/ }));
    const stampRow = screen.getByText('STAMP_COLOR', { selector: 'code' }).closest('article');
    expect(stampRow).not.toBeNull();
    const input = within(stampRow!).getByLabelText('STAMP_COLOR');
    await user.type(input, '#aabbcc');
    await user.click(within(stampRow!).getByRole('button', { name: 'Сохранить' }));
    await waitFor(() => {
      expect(fetchMock.mock.calls.some((call) => call[1]?.method === 'PATCH')).toBe(true);
    });

    await user.click(within(stampRow!).getByRole('button', { name: 'История изменений' }));
    expect(await within(stampRow!).findByText('admin@example.com')).toBeInTheDocument();
    expect(within(stampRow!).getByText(/#112233/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  }, 15_000);

  it('hides save and reveal controls from an operator', async () => {
    const user = userEvent.setup({ delay: null });
    authRole.role = 'OPERATOR';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => stampSnapshot('#4c40d2'),
      })),
    );

    render(
      <I18nextProvider i18n={i18n}>
        <SettingsPage />
      </I18nextProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /Лицензии/ }));
    await screen.findByText('TRUSTED_LICENSE');
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать секрет' })).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('shows validation feedback from the API', async () => {
    const user = userEvent.setup({ delay: null });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo, init?: RequestInit) => {
        const url = String(input);
        if (
          url.includes('/api/settings') &&
          !url.includes('/history') &&
          init?.method === 'PATCH'
        ) {
          return {
            ok: false,
            status: 400,
            statusText: 'Bad Request',
            json: async () => ({ statusCode: 400, message: 'format' }),
          };
        }
        if (url.includes('/api/settings') && !url.includes('/history')) {
          return { ok: true, json: async () => stampSnapshot('#4c40d2') };
        }
        return { ok: true, json: async () => ({ items: [], nextCursor: null }) };
      }),
    );

    render(
      <I18nextProvider i18n={i18n}>
        <SettingsPage />
      </I18nextProvider>,
    );

    await user.click(await screen.findByRole('button', { name: /Визуальный штамп/ }));
    const stampRow = (await screen.findByText('STAMP_COLOR', { selector: 'code' })).closest(
      'article',
    );
    const input = within(stampRow!).getByLabelText('STAMP_COLOR');
    await user.type(input, 'bad');
    await user.click(within(stampRow!).getByRole('button', { name: 'Сохранить' }));
    expect(await within(stampRow!).findByRole('alert')).toHaveTextContent(
      'Неверный формат значения',
    );
    vi.unstubAllGlobals();
  });
});
