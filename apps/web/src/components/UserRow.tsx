import type { ConsoleUser, Role } from '@cryptoarm/contracts';
import { ROLES } from '@cryptoarm/contracts';
import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { usersApi } from '../api/usersApi';
import { usersActionMessage } from '../users/usersActionMessage';

interface UserRowProps {
  user: ConsoleUser;
  currentUserId: string;
  token: string | null;
  onChanged: () => void;
}

export function UserRow({ user, currentUserId, token, onChanged }: UserRowProps) {
  const { t } = useTranslation();
  const rowId = useId();
  const emailId = `${rowId}-email`;
  const roleSelectId = `${rowId}-role`;
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [disableConfirm, setDisableConfirm] = useState(false);
  const [enableConfirm, setEnableConfirm] = useState(false);
  const [pendingRole, setPendingRole] = useState<Role | null>(null);

  const isSelf = user.id === currentUserId;
  const rolePending = pendingRole !== null && pendingRole !== user.role;

  const runUpdate = async (body: { role?: Role; disabled?: boolean }) => {
    setBusy(true);
    setActionError(null);
    try {
      await usersApi.update(user.id, body, { token });
      setDisableConfirm(false);
      setEnableConfirm(false);
      setPendingRole(null);
      onChanged();
    } catch (caught) {
      if (caught instanceof ApiError) {
        setActionError(usersActionMessage(t, caught));
      } else {
        setActionError(t('users.actionFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  const onRoleSelect = (nextRole: Role) => {
    if (nextRole === user.role || busy) {
      setPendingRole(null);
      return;
    }
    setPendingRole(nextRole);
    setDisableConfirm(false);
    setEnableConfirm(false);
  };

  const confirmRoleChange = () => {
    if (!pendingRole || pendingRole === user.role) {
      return;
    }
    void runUpdate({ role: pendingRole });
  };

  const cancelRoleChange = () => setPendingRole(null);

  const disableUser = () => void runUpdate({ disabled: true });
  const enableUser = () => void runUpdate({ disabled: false });

  return (
    <article className="resource user-row" aria-labelledby={emailId}>
      <div className="user-heading">
        <strong id={emailId}>
          {user.email}
          {isSelf ? <span className="hint user-self"> · {t('users.self')}</span> : null}
        </strong>
        <span className={user.disabled ? 'badge cert-status-danger' : 'badge'}>
          {user.disabled ? t('users.statusDisabled') : t('users.statusActive')}
        </span>
      </div>
      <div className="user-actions-row">
        <label htmlFor={roleSelectId} className="user-role-label">
          <span className="user-role-text">{t('users.role')}</span>
          <select
            id={roleSelectId}
            value={pendingRole ?? user.role}
            disabled={busy || user.disabled}
            onChange={(event) => onRoleSelect(event.target.value as Role)}
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`roles.${role}`)}
              </option>
            ))}
          </select>
        </label>
        <div className="user-row-controls cert-actions">
          {rolePending ? (
            <div className="cert-confirm" role="group" aria-labelledby={`${rowId}-role-prompt`}>
              <p id={`${rowId}-role-prompt`} className="hint">
                {t('users.roleChangeConfirm', {
                  email: user.email,
                  role: t(`roles.${pendingRole}`),
                })}
              </p>
              <button
                type="button"
                className="tonal btn--compact"
                onClick={() => cancelRoleChange()}
                disabled={busy}
              >
                {t('certificates.cancel')}
              </button>
              <button
                type="button"
                className="primary btn--compact"
                onClick={() => void confirmRoleChange()}
                disabled={busy}
              >
                {t('users.roleChangeConfirmYes')}
              </button>
            </div>
          ) : null}
          {user.disabled ? (
            enableConfirm ? (
              <div className="cert-confirm" role="group" aria-labelledby={`${rowId}-enable-prompt`}>
                <p id={`${rowId}-enable-prompt`} className="hint">
                  {t('users.enableConfirm', { email: user.email })}
                </p>
                <button
                  type="button"
                  className="tonal btn--compact"
                  onClick={() => setEnableConfirm(false)}
                  disabled={busy}
                >
                  {t('certificates.cancel')}
                </button>
                <button
                  type="button"
                  className="primary btn--compact"
                  onClick={() => void enableUser()}
                  disabled={busy}
                >
                  {t('users.enableConfirmYes')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="tonal btn--compact"
                onClick={() => {
                  setEnableConfirm(true);
                  setPendingRole(null);
                }}
                disabled={busy}
              >
                {t('users.enable')}
              </button>
            )
          ) : disableConfirm ? (
            <div className="cert-confirm" role="group" aria-labelledby={`${rowId}-disable-prompt`}>
              <p id={`${rowId}-disable-prompt`} className="hint">
                {t('users.disableConfirm', { email: user.email })}
              </p>
              <button
                type="button"
                className="tonal btn--compact"
                onClick={() => setDisableConfirm(false)}
                disabled={busy}
              >
                {t('certificates.cancel')}
              </button>
              <button
                type="button"
                className="danger-filled btn--compact"
                onClick={() => void disableUser()}
                disabled={busy}
              >
                {t('users.disableConfirmYes')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="danger btn--compact"
              onClick={() => {
                setDisableConfirm(true);
                setPendingRole(null);
              }}
              disabled={busy}
            >
              {t('users.disable')}
            </button>
          )}
        </div>
      </div>
      {actionError ? (
        <p className="alert" role="alert">
          {actionError}
        </p>
      ) : null}
    </article>
  );
}
