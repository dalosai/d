import { hasPermission } from '@cryptoarm/contracts';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { DemoBadge } from '../components/DemoBadge';
import { LocaleThemeControls } from './LocaleThemeControls';

export function AppShell() {
  const { t } = useTranslation();
  const { logout, user } = useAuth();
  const canManageUsers = user ? hasPermission(user.role, 'users.manage') : false;

  return (
    <div className="shell">
      <aside className="side">
        <div className="side-head">
          <div className="brand-row">
            <div className="brand">{t('app.title')}</div>
            <DemoBadge />
          </div>
          <div className="user-line">{user?.email ?? t('app.subtitle')}</div>
          {user ? <span className="badge">{t(`roles.${user.role}`)}</span> : null}
        </div>
        <nav className="nav" aria-label={t('nav.label')}>
          <NavLink to="/certificates">{t('nav.certificates')}</NavLink>
          <NavLink to="/settings">{t('nav.settings')}</NavLink>
          <NavLink to="/journal">{t('nav.journal')}</NavLink>
          {canManageUsers ? <NavLink to="/users">{t('nav.users')}</NavLink> : null}
        </nav>
        <div className="side-footer">
          <LocaleThemeControls />
          <button type="button" className="logout" onClick={logout}>
            {t('shell.logout')}
          </button>
        </div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  );
}
