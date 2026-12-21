import { hasPermission } from '@cryptoarm/contracts';
import { useCallback, useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { DemoBadge } from '../components/DemoBadge';
import { Icon, type IconName } from '../components/Icon';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { LocaleThemeControls } from './LocaleThemeControls';

type NavItem = { to: string; labelKey: string; icon: IconName };

export function AppShell() {
  const { t } = useTranslation();
  const { logout, user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const canManageUsers = user ? hasPermission(user.role, 'users.manage') : false;
  const narrowShell = useMediaQuery('(max-width: 900px)');
  const shellControls = <LocaleThemeControls />;

  const navItems: NavItem[] = [
    { to: '/certificates', labelKey: 'nav.certificates', icon: 'workspace_premium' },
    { to: '/settings', labelKey: 'nav.settings', icon: 'settings' },
    { to: '/journal', labelKey: 'nav.journal', icon: 'history' },
  ];
  if (canManageUsers) {
    navItems.push({ to: '/users', labelKey: 'nav.users', icon: 'group' });
  }

  const closeDrawer = useCallback(() => setDrawerOpen(false), []);

  useEffect(() => {
    if (!drawerOpen) {
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDrawer();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen, closeDrawer]);

  return (
    <div className={`shell${drawerOpen ? ' shell--drawer-open' : ''}`}>
      {drawerOpen ? (
        <div className="drawer-backdrop" role="presentation" onClick={closeDrawer} />
      ) : null}
      <header className="mobile-bar">
        <button
          type="button"
          className="icon-btn menu-toggle"
          onClick={() => setDrawerOpen((open) => !open)}
          aria-expanded={drawerOpen}
          aria-controls="app-sidebar"
          aria-label={drawerOpen ? t('shell.closeMenu') : t('shell.openMenu')}
        >
          <Icon name={drawerOpen ? 'close' : 'menu'} size={24} />
        </button>
        <div className="mobile-brand">
          <Icon name="shield" size={26} className="brand-icon" aria-hidden />
          <span className="brand-title">{t('app.title')}</span>
          <DemoBadge />
        </div>
        {narrowShell ? shellControls : null}
      </header>
      <aside id="app-sidebar" className="side">
        <div className="side-head">
          <div className="brand-row">
            <Icon name="shield" size={28} className="brand-icon" aria-hidden />
            <div className="brand">{t('app.title')}</div>
            <DemoBadge />
          </div>
          <div className="user-line">{user?.email ?? t('app.subtitle')}</div>
          {user ? (
            <span className="badge badge-role">
              <Icon name="person" size={14} aria-hidden />
              {t(`roles.${user.role}`)}
            </span>
          ) : null}
        </div>
        <nav className="nav" aria-label={t('nav.label')}>
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} onClick={closeDrawer}>
              <Icon name={item.icon} size={22} aria-hidden />
              <span>{t(item.labelKey)}</span>
            </NavLink>
          ))}
        </nav>
        <div className="side-footer">
          {!narrowShell || drawerOpen ? (
            <div className="side-footer-controls">{shellControls}</div>
          ) : null}
          <button type="button" className="btn btn-logout" onClick={logout}>
            <Icon name="logout" size={20} aria-hidden />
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
