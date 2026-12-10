import { maskSecret, SERVER_SETTINGS } from '@cryptoarm/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { SettingCard } from './SettingCard';

describe('SettingCard', () => {
  it('renders apply badges from the catalog', async () => {
    await i18n.changeLanguage('ru');
    const definition = SERVER_SETTINGS.find((item) => item.key === 'TRUSTED_LICENSE');
    expect(definition).toBeDefined();

    render(
      <I18nextProvider i18n={i18n}>
        <SettingCard
          definition={definition!}
          item={{
            key: 'TRUSTED_LICENSE',
            value: maskSecret('secret'),
            secret: true,
          }}
          role="OPERATOR"
          token="token"
          onSnapshot={() => {}}
        />
      </I18nextProvider>,
    );

    expect(screen.getByText('entrypoint контейнера')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Показать секрет' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument();
  });

  it('loads history when expanded', async () => {
    await i18n.changeLanguage('en');
    const definition = SERVER_SETTINGS.find((item) => item.key === 'STAMP_COLOR');
    expect(definition).toBeDefined();
    const fetchMock = vi.fn(async (input: RequestInfo) => {
      const url = String(input);
      if (url.includes('/history')) {
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: '1',
                changedAt: '2026-01-01T00:00:00.000Z',
                actorUserId: '1',
                actorEmail: 'admin@example.com',
                key: 'STAMP_COLOR',
                secret: false,
                value: '#112233',
                valueHash: null,
              },
            ],
            nextCursor: null,
          }),
        };
      }
      return { ok: true, json: async () => ({}) };
    });
    vi.stubGlobal('fetch', fetchMock);

    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <SettingCard
          definition={definition!}
          item={{ key: 'STAMP_COLOR', value: '#4c40d2', secret: false }}
          role="ADMIN"
          token="token"
          onSnapshot={() => {}}
        />
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Change history' }));
    expect(await screen.findByText(/#112233/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('keeps history rows when loading more fails', async () => {
    await i18n.changeLanguage('en');
    const definition = SERVER_SETTINGS.find((item) => item.key === 'STAMP_COLOR');
    expect(definition).toBeDefined();
    let historyCalls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo) => {
        const url = String(input);
        if (url.includes('/history')) {
          historyCalls += 1;
          if (historyCalls === 1) {
            return {
              ok: true,
              json: async () => ({
                items: [
                  {
                    id: '1',
                    changedAt: '2026-01-01T00:00:00.000Z',
                    actorUserId: '1',
                    actorEmail: 'admin@example.com',
                    key: 'STAMP_COLOR',
                    secret: false,
                    value: '#112233',
                    valueHash: null,
                  },
                ],
                nextCursor: 'more',
              }),
            };
          }
          return { ok: false, status: 500, json: async () => ({ message: 'fail' }) };
        }
        return { ok: true, json: async () => ({}) };
      }),
    );

    const user = userEvent.setup();
    render(
      <I18nextProvider i18n={i18n}>
        <SettingCard
          definition={definition!}
          item={{ key: 'STAMP_COLOR', value: '#4c40d2', secret: false }}
          role="ADMIN"
          token="token"
          onSnapshot={() => {}}
        />
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Change history' }));
    expect(await screen.findByText(/#112233/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Could not load history');
    expect(screen.getByText(/#112233/)).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});
