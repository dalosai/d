import { hasPermission } from '@cryptoarm/contracts';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';

export function UsersPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const allowed = user ? hasPermission(user.role, 'users.manage') : false;

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }
  if (!allowed) {
    return (
      <p className="alert" role="alert">
        {t('users.forbidden')}
      </p>
    );
  }

  return (
    <section>
      <h1>{t('users.title')}</h1>
      <p className="muted">{t('users.lead')}</p>
      <p>{t('users.empty')}</p>
    </section>
  );
}
