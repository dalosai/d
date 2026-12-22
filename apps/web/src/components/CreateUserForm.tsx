import { ROLES, type Role } from '@cryptoarm/contracts';
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { usersApi } from '../api/usersApi';
import { usersActionMessage } from '../users/usersActionMessage';
import { Icon } from './Icon';

interface CreateUserFormProps {
  token: string | null;
  onCreated: () => void;
  onCancel: () => void;
}

export function CreateUserForm({ token, onCreated, onCancel }: CreateUserFormProps) {
  const { t } = useTranslation();
  const formId = useId();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role>('OPERATOR');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await usersApi.create({ email, password, role }, { token });
      onCreated();
    } catch (caught) {
      if (caught instanceof ApiError) {
        if (caught.status === 409) {
          setError(t('users.createConflict'));
        } else {
          setError(usersActionMessage(t, caught) || t('users.createFailed'));
        }
      } else {
        setError(t('users.createFailed'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form id={formId} className="create-user-form" onSubmit={(event) => void submit(event)}>
      <label>
        {t('users.createEmail')}
        <input
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          disabled={busy}
          autoComplete="off"
          required
        />
      </label>
      <label>
        {t('users.createPassword')}
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={busy}
          autoComplete="new-password"
          required
          minLength={8}
        />
      </label>
      <label>
        {t('users.role')}
        <select
          value={role}
          onChange={(event) => setRole(event.target.value as Role)}
          disabled={busy}
        >
          {ROLES.map((value) => (
            <option key={value} value={value}>
              {t(`roles.${value}`)}
            </option>
          ))}
        </select>
      </label>
      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}
      <div className="modal-actions modal-actions--tight">
        <button type="button" className="tonal" onClick={onCancel} disabled={busy}>
          {t('certificates.cancel')}
        </button>
        <button type="submit" className="primary" disabled={busy}>
          <Icon name="person_add" size={20} aria-hidden />
          {busy ? t('users.createSaving') : t('users.createSubmit')}
        </button>
      </div>
    </form>
  );
}
