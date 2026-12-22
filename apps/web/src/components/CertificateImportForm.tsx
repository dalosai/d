import {
  CERT_STORES,
  MAX_CERTIFICATE_IMPORT_DER_BYTES,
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
import { FilePicker } from './FilePicker';
import { Icon } from './Icon';

interface CertificateImportFormProps {
  role: Role;
  token: string | null;
  onImported: () => void;
}

export function CertificateImportForm({ role, token, onImported }: CertificateImportFormProps) {
  const { t } = useTranslation();
  const formId = useId();
  const storeLabelId = `${formId}-store-label`;
  const passwordLabelId = `${formId}-password-label`;

  const importStores = CERT_STORES.filter((value) => canImportCertificateToStore(role, value));
  const [store, setStore] = useState<CertificateImportBody['store']>(
    importStores.includes('MY') ? 'MY' : (importStores[0] ?? 'MY'),
  );
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fileResetSignal, setFileResetSignal] = useState(0);

  if (!hasPermission(role, 'certificates.import')) {
    return null;
  }

  const clearSensitiveFields = (_form: HTMLFormElement) => {
    setPassword('');
    setFileResetSignal((value) => value + 1);
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = event.currentTarget;
    const input = form.elements.namedItem('certFile') as HTMLInputElement | null;
    const file = input?.files?.[0];
    if (!file) {
      setError(t('certificates.importPickFile'));
      return;
    }
    if (file.size > MAX_CERTIFICATE_IMPORT_DER_BYTES) {
      setError(
        t('certificates.importFileTooLarge', { maxKb: MAX_CERTIFICATE_IMPORT_DER_BYTES / 1024 }),
      );
      clearSensitiveFields(form);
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
      clearSensitiveFields(form);
      onImported();
    } catch (caught) {
      clearSensitiveFields(form);
      if (caught instanceof ApiError) {
        setError(caught.message || t('certificates.importFailed'));
      } else {
        setError(t('certificates.importFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const resetForm = (event: FormEvent<HTMLFormElement>) => {
    clearSensitiveFields(event.currentTarget);
    setError(null);
  };

  return (
    <form
      className="cert-import panel-card section-card"
      onSubmit={(event) => void submit(event)}
      onReset={resetForm}
      aria-labelledby={`${formId}-heading`}
    >
      <h2 id={`${formId}-heading`} className="cert-section-title">
        <Icon name="file_upload" size={22} aria-hidden />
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
      <FilePicker
        name="certFile"
        label={t('certificates.importFile')}
        accept=".cer,.crt,.der,.p7b,.pfx,.p12"
        disabled={busy}
        resetSignal={fileResetSignal}
      />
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
      <div className="cert-import-actions">
        <button type="reset" className="tonal" disabled={busy}>
          <Icon name="undo" size={18} aria-hidden />
          {t('certificates.importReset')}
        </button>
        <button type="submit" className="primary cert-import-submit" disabled={busy}>
          <Icon name="upload" size={20} aria-hidden />
          {busy ? t('certificates.importing') : t('certificates.import')}
        </button>
      </div>
    </form>
  );
}
