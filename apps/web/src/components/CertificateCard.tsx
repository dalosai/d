import {
  hasPermission,
  type CertificateStatus,
  type Role,
  type StoredCertificate,
} from '@cryptoarm/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { certificatesApi, downloadDerBase64 } from '../api/certificatesApi';
import { Icon } from './Icon';

interface CertificateCardProps {
  certificate: StoredCertificate;
  role: Role;
  token: string | null;
  onChanged: () => void;
}

function statusBadgeClass(status: CertificateStatus): string {
  if (status === 'expired' || status === 'revoked') {
    return 'badge cert-status-danger';
  }
  if (status === 'expiring') {
    return 'badge cert-status-warning';
  }
  return 'badge cert-status-valid';
}

export function CertificateCard({ certificate, role, token, onChanged }: CertificateCardProps) {
  const { t } = useTranslation();
  const cardId = useId();
  const subjectId = `${cardId}-subject`;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState(false);

  const canExport = hasPermission(role, 'certificates.export');
  const canDelete = hasPermission(role, 'certificates.delete');
  const canRevoke = hasPermission(role, 'certificates.revoke');

  const runAction = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      setRevokeConfirm(false);
      setDeleteConfirm(false);
      onChanged();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setActionError(caught.message || t('certificates.actionFailed'));
      } else {
        setActionError(t('certificates.actionFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const exportCert = () =>
    runAction(async () => {
      const result = await certificatesApi.export(certificate.store, certificate.thumbprintSha1, {
        token,
      });
      const safeSerial = certificate.serial.replace(/[^\w.-]+/g, '_');
      downloadDerBase64(result.derBase64, `${certificate.store}-${safeSerial}.cer`);
    });

  const deleteCert = () =>
    runAction(() =>
      certificatesApi.remove(certificate.store, certificate.thumbprintSha1, { token }),
    );

  const revokeCert = () =>
    runAction(() =>
      certificatesApi.revoke(certificate.store, certificate.thumbprintSha1, { token }),
    );

  const detailsId = `${cardId}-details`;

  return (
    <article className="resource cert-card" aria-labelledby={subjectId}>
      <div className="cert-summary">
        <div className="cert-heading">
          <strong id={subjectId}>{certificate.subject}</strong>
          <span className={statusBadgeClass(certificate.status)}>
            {t(`certificates.status.${certificate.status}`)}
          </span>
        </div>
        <span className="hint">
          {t(`certificates.stores.${certificate.store}`)} · {certificate.serial}
        </span>
        <span className="hint">
          {t('certificates.notAfter')}: {formatInstant(certificate.notAfter)}
        </span>
        <button
          type="button"
          className="btn-text cert-toggle"
          aria-expanded={open}
          aria-controls={detailsId}
          onClick={() => setOpen((value) => !value)}
        >
          <Icon name={open ? 'expand_less' : 'expand_more'} size={18} aria-hidden />
          {open ? t('certificates.hideDetails') : t('certificates.showDetails')}
        </button>
      </div>
      {open ? (
        <div id={detailsId} className="cert-details">
          <dl className="cert-meta">
            <div>
              <dt>{t('certificates.issuer')}</dt>
              <dd>{certificate.issuer}</dd>
            </div>
            <div>
              <dt>{t('certificates.notBefore')}</dt>
              <dd>{formatInstant(certificate.notBefore)}</dd>
            </div>
            <div>
              <dt>{t('certificates.thumbprintSha1')}</dt>
              <dd>{certificate.thumbprintSha1}</dd>
            </div>
            <div>
              <dt>{t('certificates.thumbprintSha256')}</dt>
              <dd>{certificate.thumbprintSha256}</dd>
            </div>
            <div>
              <dt>{t('certificates.hasPrivateKey')}</dt>
              <dd>{certificate.hasPrivateKey ? t('certificates.yes') : t('certificates.no')}</dd>
            </div>
            {certificate.revokedAt ? (
              <div>
                <dt>{t('certificates.revokedAt')}</dt>
                <dd>{formatInstant(certificate.revokedAt)}</dd>
              </div>
            ) : null}
            {certificate.keyUsage.length > 0 ? (
              <div>
                <dt>{t('certificates.keyUsage')}</dt>
                <dd>{certificate.keyUsage.join(', ')}</dd>
              </div>
            ) : null}
          </dl>
          <div className="cert-actions">
            {canExport ? (
              <button
                type="button"
                className="tonal btn--compact"
                onClick={() => void exportCert()}
                disabled={busy}
              >
                <Icon name="download" size={18} aria-hidden />
                {t('certificates.export')}
              </button>
            ) : null}
            {canDelete ? (
              deleteConfirm ? (
                <div
                  className="cert-confirm"
                  role="group"
                  aria-labelledby={`${cardId}-delete-prompt`}
                >
                  <p id={`${cardId}-delete-prompt`} className="hint">
                    {t('certificates.deleteConfirm', { subject: certificate.subject })}
                  </p>
                  <button
                    type="button"
                    className="tonal btn--compact"
                    onClick={() => setDeleteConfirm(false)}
                    disabled={busy}
                  >
                    {t('certificates.cancel')}
                  </button>
                  <button
                    type="button"
                    className="danger-filled btn--compact"
                    onClick={() => void deleteCert()}
                    disabled={busy}
                  >
                    <Icon name="delete" size={18} aria-hidden />
                    {t('certificates.deleteConfirmYes')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="danger btn--compact"
                  onClick={() => setDeleteConfirm(true)}
                  disabled={busy}
                >
                  <Icon name="delete" size={18} aria-hidden />
                  {t('certificates.delete')}
                </button>
              )
            ) : null}
            {canRevoke ? (
              revokeConfirm ? (
                <div
                  className="cert-confirm"
                  role="group"
                  aria-labelledby={`${cardId}-revoke-prompt`}
                >
                  <p id={`${cardId}-revoke-prompt`} className="hint">
                    {t('certificates.revokeConfirm', { subject: certificate.subject })}
                  </p>
                  <button
                    type="button"
                    className="tonal btn--compact"
                    onClick={() => setRevokeConfirm(false)}
                    disabled={busy}
                  >
                    {t('certificates.cancel')}
                  </button>
                  <button
                    type="button"
                    className="danger-filled btn--compact"
                    onClick={() => void revokeCert()}
                    disabled={busy}
                  >
                    <Icon name="block" size={18} aria-hidden />
                    {t('certificates.revokeConfirmYes')}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  className="danger btn--compact"
                  onClick={() => setRevokeConfirm(true)}
                  disabled={busy}
                >
                  <Icon name="block" size={18} aria-hidden />
                  {t('certificates.revoke')}
                </button>
              )
            ) : null}
          </div>
          {actionError ? (
            <p className="alert" role="alert">
              {actionError}
            </p>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}

function formatInstant(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleString();
}
