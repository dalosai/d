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

  const isSelf = user.id === currentUserId;

  const runUpdate = async (body: { role?: Role; disabled?: boolean }) => {
    setBusy(true);
    setActionError(null);
    try {
      await usersApi.update(user.id, body, { token });
      setDisableConfirm(false);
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

  const onRoleChange = (nextRole: Role) => {
    if (nextRole === user.role || busy) {
      return;
    }
    void runUpdate({ role: nextRole });
  };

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
      <div className="cert-actions user-actions">
        <label htmlFor={roleSelectId} className="user-role-label">
          {t('users.role')}
          <select
            id={roleSelectId}
            value={user.role}
            disabled={busy}
            onChange={(event) => onRoleChange(event.target.value as Role)}
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {t(`roles.${role}`)}
              </option>
            ))}
          </select>
        </label>
        {user.disabled ? (
          <button type="button" onClick={() => void enableUser()} disabled={busy}>
            {t('users.enable')}
          </button>
        ) : disableConfirm ? (
          <div className="cert-confirm" role="group" aria-labelledby={`${rowId}-disable-prompt`}>
            <p id={`${rowId}-disable-prompt`} className="hint">
              {t('users.disableConfirm', { email: user.email })}
            </p>
            <button type="button" onClick={() => void disableUser()} disabled={busy}>
              {t('users.disableConfirmYes')}
            </button>
            <button type="button" onClick={() => setDisableConfirm(false)} disabled={busy}>
              {t('certificates.cancel')}
            </button>
          </div>
        ) : (
          <button type="button" onClick={() => setDisableConfirm(true)} disabled={busy}>
            {t('users.disable')}
          </button>
        )}
      </div>
      {actionError ? (
        <p className="alert" role="alert">
          {actionError}
        </p>
      ) : null}
    </article>
  );
}
