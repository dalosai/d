import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';

export function RequireAuth({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const { token, ready } = useAuth();
  if (!ready) {
    return <p className="muted">{t('list.loading')}</p>;
  }
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return children;
}
