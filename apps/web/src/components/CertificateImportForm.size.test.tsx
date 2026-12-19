import { MAX_CERTIFICATE_IMPORT_DER_BYTES } from '@cryptoarm/contracts';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import { CertificateImportForm } from './CertificateImportForm';

describe('CertificateImportForm size limit', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('ru');
  });

  it('blocks oversized files before calling the API', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    render(
      <I18nextProvider i18n={i18n}>
        <CertificateImportForm role="OPERATOR" token="token" onImported={() => {}} />
      </I18nextProvider>,
    );

    const file = new File([new Uint8Array(MAX_CERTIFICATE_IMPORT_DER_BYTES + 1)], 'large.pfx', {
      type: 'application/x-pkcs12',
    });
    const input = screen.getByLabelText('Файл сертификата');
    await user.upload(input, file);
    await user.click(screen.getByRole('button', { name: 'Импортировать' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('64 КБ');
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
