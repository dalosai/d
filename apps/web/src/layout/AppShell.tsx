import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { LocaleThemeControls } from './LocaleThemeControls';

export function AppShell() {
  const { t } = useTranslation();
  const { logout, user } = useAuth();

  return (
    <div className="shell">
      <aside className="side">
        <div>
          <div className="brand">{t('app.title')}</div>
          <div className="muted">{user?.email ?? t('app.subtitle')}</div>
        </div>
        <nav className="nav">
          <NavLink to="/certificates">{t('nav.certificates')}</NavLink>
          <NavLink to="/settings">{t('nav.settings')}</NavLink>
          <NavLink to="/journal">{t('nav.journal')}</NavLink>
        </nav>
        <div className="side-footer">
          <LocaleThemeControls />
          <button type="button" onClick={logout}>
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
