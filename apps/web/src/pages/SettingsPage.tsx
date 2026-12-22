import {
  maskSecret,
  SETTING_GROUPS,
  SERVER_SETTINGS,
  type SettingDefinition,
} from '@cryptoarm/contracts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { settingsApi } from '../api/settingsApi';
import type { SettingSnapshotItem, SettingsSnapshot } from '../api/settings-types';
import { useAuth } from '../auth/AuthProvider';
import { SettingCard } from '../components/SettingCard';
import { PageTitle } from '../components/PageTitle';
import { Icon } from '../components/Icon';

function itemMap(snapshot: SettingsSnapshot | null): Map<string, SettingSnapshotItem> {
  return new Map((snapshot?.items ?? []).map((item) => [item.key, item]));
}

function fallbackItem(definition: SettingDefinition): SettingSnapshotItem {
  const raw = definition.defaultValue ?? '';
  return {
    key: definition.key,
    secret: definition.secret,
    value: definition.secret ? maskSecret(raw) : raw,
  };
}

function initialExpandedGroups(): Record<string, boolean> {
  return Object.fromEntries(SETTING_GROUPS.map((group) => [group, false]));
}

export function SettingsPage() {
  const { t } = useTranslation();
  const { user, token } = useAuth();
  const [snapshot, setSnapshot] = useState<SettingsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedGroups, setExpandedGroups] = useState(initialExpandedGroups);

  const toggleGroup = useCallback((group: string) => {
    setExpandedGroups((current) => ({ ...current, [group]: !current[group] }));
  }, []);

  const load = useCallback(
    async (signal: AbortSignal) => {
      setLoading(true);
      setError(null);
      try {
        const data = await settingsApi.list({ token, signal });
        if (!signal.aborted) {
          setSnapshot(data);
        }
      } catch (err) {
        if (!signal.aborted) {
          setError(
            err instanceof ApiError && err.status === 403
              ? t('settings.forbidden')
              : t('settings.loadFailed'),
          );
        }
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [t, token],
  );

  useEffect(() => {
    if (!user) {
      return;
    }
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [user, load]);

  const values = useMemo(() => itemMap(snapshot), [snapshot]);

  if (!user) {
    return <p role="status">{t('list.loading')}</p>;
  }

  if (loading && !snapshot) {
    return (
      <section>
        <PageTitle icon="settings">{t('settings.title')}</PageTitle>
        <p role="status">{t('list.loading')}</p>
      </section>
    );
  }

  if (error) {
    return (
      <section>
        <PageTitle icon="settings">{t('settings.title')}</PageTitle>
        <p className="alert" role="alert">
          {error}
        </p>
        <button
          type="button"
          className="tonal"
          onClick={() => void load(new AbortController().signal)}
        >
          <Icon name="refresh" size={18} aria-hidden />
          {t('list.retry')}
        </button>
      </section>
    );
  }

  return (
    <section>
      <header className="page-header">
        <div>
          <PageTitle icon="settings">{t('settings.title')}</PageTitle>
          <p className="muted">{t('settings.lead')}</p>
        </div>
      </header>
      {snapshot ? (
        <p className="hint">
          {t('settings.revision')}: {snapshot.revision}
        </p>
      ) : null}
      {SETTING_GROUPS.map((group) => {
        const items = SERVER_SETTINGS.filter((item) => item.group === group);
        const expanded = expandedGroups[group] ?? false;
        const panelId = `settings-group-${group}`;
        const title = t(`groups.${group}`);
        return (
          <section className="setting-group" key={group}>
            <h2 className="setting-group-heading">
              <button
                type="button"
                className="setting-group-toggle"
                aria-expanded={expanded}
                aria-controls={panelId}
                onClick={() => toggleGroup(group)}
              >
                <Icon
                  name={expanded ? 'expand_more' : 'chevron_right'}
                  size={22}
                  className="setting-group-chevron"
                  aria-hidden
                />
                <span className="setting-group-title">{title}</span>
                <span className="setting-group-count" aria-hidden>
                  {items.length}
                </span>
              </button>
            </h2>
            <div id={panelId} className="setting-group-panel" hidden={!expanded}>
              {items.map((definition) => {
                const item = values.get(definition.key) ?? fallbackItem(definition);
                return (
                  <SettingCard
                    key={definition.key}
                    definition={definition}
                    item={item}
                    role={user.role}
                    token={token}
                    onSnapshot={setSnapshot}
                  />
                );
              })}
            </div>
          </section>
        );
      })}
    </section>
  );
}
