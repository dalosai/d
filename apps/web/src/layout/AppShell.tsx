import { hasPermission } from '@cryptoarm/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth/AuthProvider';
import { BrandLogo } from '../components/BrandLogo';
import { DemoBadge } from '../components/DemoBadge';
import { Icon, type IconName } from '../components/Icon';
import { useMediaQuery } from '../hooks/useMediaQuery';
import { useSidebarCollapsed } from '../hooks/useSidebarCollapsed';
import { DropdownPlacementProvider } from './DropdownPlacementContext';
import { ThemeControls } from './ThemeControls';

type NavItem = { to: string; labelKey: string; icon: IconName };

export function AppShell() {
  const { t } = useTranslation();
  const { logout, user } = useAuth();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const canManageUsers = user ? hasPermission(user.role, 'users.manage') : false;
  const narrowShell = useMediaQuery('(max-width: 900px)');
  const desktopShell = useMediaQuery('(min-width: 901px)');
  const { collapsed: sidebarCollapsed, toggleCollapsed } = useSidebarCollapsed(desktopShell);

  const showHeaderControls = narrowShell && !drawerOpen;
  const showFooterControls = !narrowShell || drawerOpen;

  const navItems: NavItem[] = [
    { to: '/dashboard', labelKey: 'nav.dashboard', icon: 'space_dashboard' },
    { to: '/certificates', labelKey: 'nav.certificates', icon: 'workspace_premium' },
    { to: '/settings', labelKey: 'nav.settings', icon: 'settings' },
    { to: '/journal', labelKey: 'nav.journal', icon: 'history' },
  ];
  if (canManageUsers) {
    navItems.push({ to: '/users', labelKey: 'nav.users', icon: 'group' });
  }
  navItems.push({ to: '/profile', labelKey: 'nav.profile', icon: 'account_circle' });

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

  const shellClass = [
    'shell',
    drawerOpen ? 'shell--drawer-open' : '',
    sidebarCollapsed && desktopShell ? 'shell--sidebar-collapsed' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const collapseLabel = sidebarCollapsed ? t('shell.expandSidebar') : t('shell.collapseSidebar');

  return (
    <DropdownPlacementProvider preferMenuRight={sidebarCollapsed && desktopShell}>
      <div className={`${shellClass} app-shell`}>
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
            <BrandLogo size={26} className="brand-logo" />
            <span className="brand-title">{t('app.title')}</span>
            <DemoBadge />
          </div>
          {showHeaderControls ? <ThemeControls /> : null}
        </header>
        <aside id="app-sidebar" className="side">
          <div className="side-head">
            <div className="brand-row">
              {desktopShell ? (
                <button
                  type="button"
                  className="icon-btn sidebar-collapse-btn"
                  onClick={toggleCollapsed}
                  aria-expanded={!sidebarCollapsed}
                  aria-controls="app-sidebar"
                  aria-label={collapseLabel}
                  title={collapseLabel}
                >
                  <Icon
                    name={sidebarCollapsed ? 'left_panel_open' : 'left_panel_close'}
                    size={22}
                  />
                </button>
              ) : null}
              <BrandLogo size={28} className="brand-logo" />
              <div className="brand side-brand-text">{t('app.title')}</div>
              <span className="side-brand-demo">
                <DemoBadge />
              </span>
            </div>
            <div className="user-line side-brand-text">
              {user ? (
                <Link className="user-profile-link" to="/profile" onClick={closeDrawer}>
                  {user.email}
                </Link>
              ) : (
                t('app.subtitle')
              )}
            </div>
            {user ? (
              <span className="badge badge-role side-brand-text">
                <Icon name="person" size={14} aria-hidden />
                {t(`roles.${user.role}`)}
              </span>
            ) : null}
          </div>
          <nav className="nav" aria-label={t('nav.label')}>
            {navItems.map((item) => {
              const label = t(item.labelKey);
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={closeDrawer}
                  title={label}
                  aria-label={label}
                >
                  <Icon name={item.icon} size={22} aria-hidden />
                  <span className="nav-label">{label}</span>
                </NavLink>
              );
            })}
          </nav>
          <div className="side-footer">
            {showFooterControls ? (
              <div className="side-footer-controls">
                <ThemeControls />
              </div>
            ) : null}
            <button
              type="button"
              className="btn tonal btn-logout"
              onClick={logout}
              title={t('shell.logout')}
            >
              <Icon name="logout" size={20} aria-hidden />
              <span className="btn-logout-label">{t('shell.logout')}</span>
            </button>
          </div>
        </aside>
        <main className="content main-content">
          <div className="content-inner">
            <Outlet />
          </div>
        </main>
      </div>
    </DropdownPlacementProvider>
  );
}
