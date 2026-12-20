import type { ConsoleUser } from '@cryptoarm/contracts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { UserRow } from './UserRow';

const operatorUser: ConsoleUser = {
  id: 'user-2',
  email: 'operator@example.com',
  role: 'OPERATOR',
  disabled: false,
};

describe('UserRow', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru');
  });

  it('asks for confirmation before disable', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ...operatorUser, disabled: true }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <UserRow user={operatorUser} currentUserId="admin-1" token="token" onChanged={() => {}} />
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Отключить' }));
    const panel = screen.getByRole('group');
    expect(within(panel).getByText(/Отключить «operator@example.com»/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(within(panel).getByRole('button', { name: 'Отключить' }));
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const calls = fetchMock.mock.calls as unknown as [RequestInfo, RequestInit?][];
    const patchBody = calls[0]?.[1]?.body;
    expect(JSON.parse(String(patchBody))).toEqual({ disabled: true });
    vi.unstubAllGlobals();
  });

  it('shows an API error when the backend refuses the change', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: false,
      status: 409,
      statusText: 'Conflict',
      json: async () => ({
        code: 'last_active_administrator',
        message: 'The last active administrator cannot be changed',
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <UserRow
          user={{ ...operatorUser, id: 'admin-1', role: 'ADMIN' }}
          currentUserId="admin-1"
          token="token"
          onChanged={() => {}}
        />
      </I18nextProvider>,
    );

    const roleSelect = screen.getByLabelText('Роль');
    await user.selectOptions(roleSelect, 'OPERATOR');
    const rolePanel = screen.getByRole('group', {
      name: /Назначить роль «Оператор» для «operator@example.com»/,
    });
    await user.click(within(rolePanel).getByRole('button', { name: 'Сменить роль' }));
    expect(
      await screen.findByText('Нельзя изменить последнего активного администратора'),
    ).toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it('asks for confirmation before a role change', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ...operatorUser, role: 'ADMIN' }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <UserRow user={operatorUser} currentUserId="admin-1" token="token" onChanged={() => {}} />
      </I18nextProvider>,
    );

    await user.selectOptions(screen.getByLabelText('Роль'), 'ADMIN');
    const panel = screen.getByRole('group', {
      name: /Назначить роль «Администратор» для «operator@example.com»/,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(within(panel).getByRole('button', { name: 'Сменить роль' }));
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    vi.unstubAllGlobals();
  });

  it('asks for confirmation before enable', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ...operatorUser, disabled: false }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const disabledUser = { ...operatorUser, disabled: true };

    render(
      <I18nextProvider i18n={i18n}>
        <UserRow user={disabledUser} currentUserId="admin-1" token="token" onChanged={() => {}} />
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Включить' }));
    const panel = screen.getByRole('group', {
      name: /Снова включить «operator@example.com»/,
    });
    expect(fetchMock).not.toHaveBeenCalled();
    await user.click(within(panel).getByRole('button', { name: 'Включить' }));
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    vi.unstubAllGlobals();
  });
});
