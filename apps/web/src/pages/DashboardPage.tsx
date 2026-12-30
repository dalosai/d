import type { DashboardStats } from '@cryptoarm/contracts';
import { hasPermission } from '@cryptoarm/contracts';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { statsApi } from '../api/statsApi';
import type { AuditListItem } from '../api/audit-types';
import { useAuth } from '../auth/AuthProvider';
import { DashboardMetricCard } from '../components/DashboardMetricCard';
import { Icon } from '../components/Icon';
import { JournalEventDetailsModal } from '../components/JournalEventDetailsModal';
import { JournalEventRow } from '../components/JournalEventRow';
import { PageTitle } from '../components/PageTitle';

function serverStatusTone(
  server: NonNullable<DashboardStats['server']>,
): 'default' | 'success' | 'warning' | 'danger' {
  if (!server.configured) {
    return 'warning';
  }
  if (server.linkState === 'reachable') {
    return 'success';
  }
  return 'danger';
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { token, user } = useAuth();
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [detailsItem, setDetailsItem] = useState<AuditListItem | null>(null);

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const data = await statsApi.get({ token, signal });
        setStats(data);
      } catch (caught) {
        if (signal.aborted) {
          return;
        }
        if (caught instanceof ApiError) {
          setError(caught.message || t('dashboard.loadFailed'));
        } else {
          setError(t('dashboard.loadFailed'));
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [token, t],
  );

  useEffect(() => {
    if (!token) {
      return;
    }
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load, token]);

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }

  const canSeeUsers = hasPermission(user.role, 'users.manage');

  const serverLabel = (server: NonNullable<DashboardStats['server']>) => {
    if (!server.configured) {
      return t('dashboard.server.unconfigured');
    }
    if (server.linkState === 'reachable') {
      return t('dashboard.server.reachable');
    }
    return t('dashboard.server.unreachable');
  };

  return (
    <section className="dashboard-page">
      <header className="page-header">
        <div>
          <PageTitle icon="space_dashboard">{t('dashboard.title')}</PageTitle>
          <p className="muted">{t('dashboard.lead')}</p>
        </div>
        <div className="page-header-actions">
          <button
            type="button"
            className="tonal"
            disabled={loading}
            onClick={() => {
              const controller = new AbortController();
              void load(controller.signal);
            }}
          >
            <Icon name="refresh" size={20} aria-hidden />
            {t('dashboard.refresh')}
          </button>
        </div>
      </header>

      {error ? (
        <p className="alert" role="alert">
          {error}
        </p>
      ) : null}

      {loading && !stats ? <p role="status">{t('list.loading')}</p> : null}

      {stats ? (
        <>
          <div className="dashboard-metrics">
            {stats.certificates ? (
              <>
                <DashboardMetricCard
                  icon="workspace_premium"
                  label={t('dashboard.metrics.certificatesTotal')}
                  value={stats.certificates.total}
                  hint={t('dashboard.metrics.certificatesByStore', {
                    root: stats.certificates.byStore.ROOT,
                    ca: stats.certificates.byStore.CA,
                    my: stats.certificates.byStore.MY,
                  })}
                />
                <DashboardMetricCard
                  icon="warning"
                  label={t('dashboard.metrics.expiring30')}
                  value={stats.certificates.expiringWithin30Days}
                  tone={stats.certificates.expiringWithin30Days > 0 ? 'warning' : 'default'}
                />
                <DashboardMetricCard
                  icon="error"
                  label={t('dashboard.metrics.expired')}
                  value={stats.certificates.expired}
                  tone={stats.certificates.expired > 0 ? 'danger' : 'default'}
                />
                <DashboardMetricCard
                  icon="block"
                  label={t('dashboard.metrics.revoked')}
                  value={stats.certificates.revoked}
                />
              </>
            ) : null}

            {stats.journal ? (
              <>
                <DashboardMetricCard
                  icon="history"
                  label={t('dashboard.metrics.journal24h')}
                  value={stats.journal.last24Hours}
                />
                <DashboardMetricCard
                  icon="history"
                  label={t('dashboard.metrics.journal7d')}
                  value={stats.journal.last7Days}
                />
              </>
            ) : null}

            {stats.settings ? (
              <DashboardMetricCard
                icon="tune"
                label={t('dashboard.metrics.settingsRevision')}
                value={stats.settings.revision}
              />
            ) : null}

            {stats.server ? (
              <DashboardMetricCard
                icon="desktop_windows"
                label={t('dashboard.metrics.serverStatus')}
                value={serverLabel(stats.server)}
                hint={
                  stats.server.appliedRevision !== null
                    ? t('dashboard.metrics.serverRevision', {
                        revision: stats.server.appliedRevision,
                      })
                    : undefined
                }
                tone={serverStatusTone(stats.server)}
              />
            ) : null}

            {stats.users && canSeeUsers ? (
              <>
                <DashboardMetricCard
                  icon="groups"
                  label={t('dashboard.metrics.usersActive')}
                  value={stats.users.active}
                  hint={t('dashboard.metrics.usersTotal', { total: stats.users.total })}
                />
                <DashboardMetricCard
                  icon="admin_panel_settings"
                  label={t('dashboard.metrics.usersAdmins')}
                  value={stats.users.byRole.ADMIN}
                  hint={t('dashboard.metrics.usersOperators', {
                    count: stats.users.byRole.OPERATOR,
                  })}
                />
              </>
            ) : null}
          </div>

          {stats.recentEvents && stats.recentEvents.length > 0 ? (
            <section className="dashboard-recent panel-card section-card">
              <div className="dashboard-recent-head">
                <h2 className="dashboard-section-title">{t('dashboard.recentEvents')}</h2>
                <Link className="dashboard-recent-link" to="/journal">
                  {t('dashboard.viewJournal')}
                </Link>
              </div>
              <div className="dashboard-recent-list">
                {stats.recentEvents.map((item) => (
                  <JournalEventRow
                    key={item.id}
                    item={item}
                    onOpenDetails={() => setDetailsItem(item)}
                  />
                ))}
              </div>
            </section>
          ) : stats.journal ? (
            <p className="empty-state muted" role="status">
              <Icon name="inbox" size={32} aria-hidden />
              {t('dashboard.noEvents')}
            </p>
          ) : null}
        </>
      ) : null}

      {!loading && !error && stats && !stats.certificates && !stats.journal ? (
        <p className="empty-state muted" role="status">
          {t('dashboard.empty')}
        </p>
      ) : null}

      {detailsItem ? (
        <JournalEventDetailsModal item={detailsItem} onClose={() => setDetailsItem(null)} />
      ) : null}
    </section>
  );
}
