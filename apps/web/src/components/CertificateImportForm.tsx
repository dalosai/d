import {
  CERT_STORES,
  canImportCertificateToStore,
  hasPermission,
  type Role,
} from '@cryptoarm/contracts';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import {
  certificatesApi,
  readFileAsDerBase64,
  type CertificateImportBody,
} from '../api/certificatesApi';

interface CertificateImportFormProps {
  role: Role;
  token: string | null;
  onImported: () => void;
}

export function CertificateImportForm({ role, token, onImported }: CertificateImportFormProps) {
  const { t } = useTranslation();
  const formId = useId();
  const storeLabelId = `${formId}-store-label`;
  const fileLabelId = `${formId}-file-label`;
  const passwordLabelId = `${formId}-password-label`;

  const importStores = CERT_STORES.filter((value) => canImportCertificateToStore(role, value));
  const [store, setStore] = useState<CertificateImportBody['store']>(
    importStores.includes('MY') ? 'MY' : (importStores[0] ?? 'MY'),
  );
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!hasPermission(role, 'certificates.import')) {
    return null;
  }

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('certFile') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) {
      setError(t('certificates.importPickFile'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const derBase64 = await readFileAsDerBase64(file);
      const body: CertificateImportBody = { store, derBase64 };
      if (password.trim()) {
        body.password = password;
      }
      await certificatesApi.import(body, { token });
      setPassword('');
      if (input) {
        input.value = '';
      }
      onImported();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setError(caught.message || t('certificates.importFailed'));
      } else {
        setError(t('certificates.importFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="cert-import"
      onSubmit={(event) => void submit(event)}
      aria-labelledby={`${formId}-heading`}
    >
      <h2 id={`${formId}-heading`} className="cert-section-title">
        {t('certificates.importTitle')}
      </h2>
      <p className="hint">{t('certificates.importLead')}</p>
      <label id={storeLabelId}>
        {t('certificates.store')}
        <select
          aria-labelledby={storeLabelId}
          value={store}
          onChange={(event) => setStore(event.target.value as CertificateImportBody['store'])}
          disabled={busy}
        >
          {importStores.map((value) => (
            <option key={value} value={value}>
              {t(`certificates.stores.${value}`)}
            </option>
          ))}
        </select>
      </label>
      <label id={fileLabelId}>
        {t('certificates.importFile')}
        <input
          aria-labelledby={fileLabelId}
          type="file"
          name="certFile"
          accept=".cer,.crt,.der,.p7b,.pfx,.p12"
          disabled={busy}
        />
      </label>
      <label id={passwordLabelId}>
        {t('certificates.importPassword')}
        <input
          aria-labelledby={passwordLabelId}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={busy}
          autoComplete="off"
        />
      </label>
      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className="primary cert-import-submit" disabled={busy}>
        {busy ? t('certificates.importing') : t('certificates.import')}
      </button>
    </form>
  );
}
