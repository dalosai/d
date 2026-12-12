import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import type { StoredCertificate } from '@cryptoarm/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { CertificateCard } from './CertificateCard';

const baseCert: StoredCertificate = {
  store: 'MY',
  subject: 'CN=User',
  issuer: 'CN=CA',
  serial: '42',
  thumbprintSha1: 'sha1',
  thumbprintSha256: 'sha256',
  signatureAlgorithmOid: '1.2.3',
  notBefore: '2020-01-01T00:00:00.000Z',
  notAfter: '2030-01-01T00:00:00.000Z',
  keyUsage: ['digitalSignature'],
  hasPrivateKey: true,
  status: 'valid',
  revokedAt: null,
};

describe('CertificateCard', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru');
  });

  it('marks an expired certificate and hides revoke for operators', async () => {
    const user = userEvent.setup();
    const expired: StoredCertificate = { ...baseCert, status: 'expired' };
    render(
      <I18nextProvider i18n={i18n}>
        <CertificateCard certificate={expired} role="OPERATOR" token="token" onChanged={() => {}} />
      </I18nextProvider>,
    );

    expect(screen.getByText('Просрочен')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Подробнее' }));
    expect(screen.getByRole('button', { name: 'Экспорт' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Удалить' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Отозвать' })).not.toBeInTheDocument();
  });

  it('asks for confirmation before revoke for an administrator', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <CertificateCard certificate={baseCert} role="ADMIN" token="token" onChanged={() => {}} />
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Подробнее' }));
    await user.click(screen.getByRole('button', { name: 'Отозвать' }));
    const panel = screen.getByRole('group');
    expect(within(panel).getByText(/Отозвать сертификат/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(within(panel).getByRole('button', { name: 'Отозвать' }));
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    const calls = fetchMock.mock.calls as unknown as [RequestInfo, RequestInit?][];
    const firstCall = calls.find((call) => String(call[0]).includes('/revoke'));
    expect(firstCall).toBeDefined();
    const url = String(firstCall![0]);
    expect(url).toContain('/api/certificates/MY/sha1/revoke');
    vi.unstubAllGlobals();
  });

  it('asks for confirmation before delete for an administrator', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ ok: true }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <CertificateCard certificate={baseCert} role="ADMIN" token="token" onChanged={() => {}} />
      </I18nextProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Подробнее' }));
    await user.click(screen.getByRole('button', { name: 'Удалить' }));
    const panel = screen.getByRole('group');
    expect(within(panel).getByText(/Удалить сертификат/)).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();

    await user.click(within(panel).getByRole('button', { name: 'Удалить' }));
    await vi.waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });
    vi.unstubAllGlobals();
  });
});
