import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { CertificateImportForm } from './CertificateImportForm';

describe('CertificateImportForm', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru');
  });

  it('posts import payload and surfaces API errors', async () => {
    const user = userEvent.setup();
    const onImported = vi.fn();
    let callCount = 0;
    const fetchMock = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) {
        return {
          ok: false,
          status: 400,
          statusText: 'Bad Request',
          json: async () => ({ message: 'bad cert' }),
        };
      }
      return {
        ok: true,
        json: async () => ({
          store: 'MY',
          subject: 'CN=X',
          issuer: 'CN=CA',
          serial: '1',
          thumbprintSha1: 'ab',
          thumbprintSha256: 'cd',
          signatureAlgorithmOid: '1',
          notBefore: '2020-01-01T00:00:00.000Z',
          notAfter: '2030-01-01T00:00:00.000Z',
          keyUsage: [],
          hasPrivateKey: false,
          status: 'valid',
          revokedAt: null,
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <CertificateImportForm role="OPERATOR" token="token" onImported={onImported} />
      </I18nextProvider>,
    );

    const file = new File([new Uint8Array([9])], 'user.cer', { type: 'application/pkix-cert' });
    const input = screen.getByLabelText('Файл сертификата');
    await user.upload(input, file);
    const password = screen.getByLabelText('Пароль PFX (необязательно)');
    await user.type(password, 'secret-pfx');
    await user.click(screen.getByRole('button', { name: 'Импортировать' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('bad cert');
    expect(password).toHaveValue('');
    expect(onImported).not.toHaveBeenCalled();

    await user.upload(input, file);
    await user.click(screen.getByRole('button', { name: 'Импортировать' }));
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
    const lastCall = fetchMock.mock.calls.at(-1) as [RequestInfo, RequestInit] | undefined;
    const body = JSON.parse(String(lastCall?.[1]?.body ?? '{}'));
    expect(body.store).toBe('MY');
    expect(body.derBase64).toBe('CQ==');
    vi.unstubAllGlobals();
  });
});
