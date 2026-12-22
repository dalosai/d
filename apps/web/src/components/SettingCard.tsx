import { hasPermission, type SettingDefinition, type Role } from '@cryptoarm/contracts';
import { useCallback, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/client';
import { settingsApi } from '../api/settingsApi';
import type {
  SettingHistoryItem,
  SettingSnapshotItem,
  SettingsSnapshot,
} from '../api/settings-types';
import { settingsValidationMessage } from '../settings/settingsValidationMessage';
import { Icon } from './Icon';

interface SettingCardProps {
  definition: SettingDefinition;
  item: SettingSnapshotItem;
  role: Role;
  token: string | null;
  onSnapshot: (snapshot: SettingsSnapshot) => void;
}

export function SettingCard({ definition, item, role, token, onSnapshot }: SettingCardProps) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language.startsWith('en') ? 'en' : 'ru';
  const inputId = useId();
  const canWrite = hasPermission(role, 'settings.write');
  const canReveal = hasPermission(role, 'settings.secrets.reveal');
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [revealError, setRevealError] = useState<string | null>(null);
  const [revealing, setRevealing] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<SettingHistoryItem[]>([]);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);

  const displayValue = definition.secret ? item.value : item.value || t('settings.unset');

  const save = async () => {
    setSaving(true);
    setSaveError(null);
    try {
      const snapshot = await settingsApi.update(definition.key, draft, { token });
      onSnapshot(snapshot);
      setDraft('');
      setRevealed(null);
    } catch (error) {
      if (error instanceof ApiError) {
        setSaveError(settingsValidationMessage(t, error));
      } else {
        setSaveError(t('settings.saveFailed'));
      }
    } finally {
      setSaving(false);
    }
  };

  const reveal = async () => {
    if (!definition.secret || !canReveal) {
      return;
    }
    setRevealing(true);
    setRevealError(null);
    try {
      const result = await settingsApi.reveal(definition.key, { token });
      setRevealed(result.value);
    } catch {
      setRevealError(t('settings.revealFailed'));
    } finally {
      setRevealing(false);
    }
  };

  const loadHistory = useCallback(
    async (cursor: string | null, append: boolean) => {
      setHistoryLoading(true);
      setHistoryError(null);
      try {
        const page = await settingsApi.history(definition.key, { cursor, limit: 20, token });
        setHistory((prev) => (append ? [...prev, ...page.items] : page.items));
        setHistoryCursor(page.nextCursor);
      } catch {
        setHistoryError(t('settings.historyFailed'));
      } finally {
        setHistoryLoading(false);
      }
    },
    [definition.key, t, token],
  );

  const toggleHistory = async () => {
    const next = !historyOpen;
    setHistoryOpen(next);
    if (next && history.length === 0 && !historyLoading) {
      await loadHistory(null, false);
    }
  };

  const renderEditor = () => {
    if (!canWrite) {
      return null;
    }
    const placeholder = definition.secret
      ? t('settings.secretPlaceholder')
      : t('settings.valuePlaceholder');
    const labelledBy = `${inputId}-key`;
    if (definition.type === 'boolean') {
      return (
        <select
          id={inputId}
          aria-labelledby={labelledBy}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={saving}
        >
          <option value="">{t('settings.pickValue')}</option>
          <option value="true">{t('settings.booleanTrue')}</option>
          <option value="false">{t('settings.booleanFalse')}</option>
        </select>
      );
    }
    if (definition.type === 'enum' && definition.enumValues?.length) {
      return (
        <select
          id={inputId}
          aria-labelledby={labelledBy}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={saving}
        >
          <option value="">{t('settings.pickValue')}</option>
          {definition.enumValues.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </select>
      );
    }
    return (
      <input
        id={inputId}
        aria-labelledby={labelledBy}
        type={definition.secret ? 'password' : 'text'}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder={placeholder}
        disabled={saving}
        autoComplete="off"
      />
    );
  };

  return (
    <article className="setting" aria-labelledby={`${inputId}-key`}>
      <code id={`${inputId}-key`}>{definition.key}</code>
      <div className="badges">
        <span className="badge">{t(`apply.${definition.apply}`)}</span>
        {definition.secret ? <span className="badge">{t('settings.secret')}</span> : null}
        {!definition.inExample ? <span className="badge">{t('settings.notInExample')}</span> : null}
        {definition.origin === 'example-only' ? (
          <span className="badge">{t('settings.exampleOnly')}</span>
        ) : null}
      </div>
      <p className="hint">{definition.description[lang]}</p>
      <p className="hint">
        {t('settings.default')}: {definition.defaultValue || t('settings.unset')}
      </p>
      <p className="setting-value">
        <span className="hint">{t('settings.current')}:</span>{' '}
        <span data-testid={`value-${definition.key}`}>
          {definition.secret && revealed !== null ? revealed : displayValue}
        </span>
      </p>
      {definition.secret && canReveal ? (
        <div className="setting-actions">
          {revealed !== null ? (
            <button type="button" className="tonal btn--compact" onClick={() => setRevealed(null)}>
              <Icon name="visibility_off" size={18} aria-hidden />
              {t('settings.hideSecret')}
            </button>
          ) : (
            <button
              type="button"
              className="tonal btn--compact"
              onClick={() => void reveal()}
              disabled={revealing}
            >
              <Icon name="visibility" size={18} aria-hidden />
              {revealing ? t('settings.revealing') : t('settings.reveal')}
            </button>
          )}
          {revealError ? (
            <p className="alert" role="alert">
              {revealError}
            </p>
          ) : null}
        </div>
      ) : null}
      {canWrite ? (
        <form
          className="setting-form"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {renderEditor()}
          {saveError ? (
            <p className="alert" role="alert">
              {saveError}
            </p>
          ) : null}
          <footer className="form-actions form-actions--tight">
            <button
              type="submit"
              className="primary setting-save"
              disabled={saving || draft === ''}
            >
              <Icon name="save" size={18} aria-hidden />
              {saving ? t('settings.saving') : t('settings.save')}
            </button>
          </footer>
        </form>
      ) : null}
      <SettingHistorySection
        historyOpen={historyOpen}
        toggleHistory={() => void toggleHistory()}
        history={history}
        historyLoading={historyLoading}
        historyError={historyError}
        historyCursor={historyCursor}
        onLoadMore={() => void loadHistory(historyCursor, true)}
        definitionKey={definition.key}
      />
    </article>
  );
}

function SettingHistorySection({
  historyOpen,
  toggleHistory,
  history,
  historyLoading,
  historyError,
  historyCursor,
  onLoadMore,
  definitionKey,
}: {
  historyOpen: boolean;
  toggleHistory: () => void;
  history: SettingHistoryItem[];
  historyLoading: boolean;
  historyError: string | null;
  historyCursor: string | null;
  onLoadMore: () => void;
  definitionKey: string;
}) {
  const { t } = useTranslation();
  return (
    <div className="setting-history">
      <button
        type="button"
        className="btn-text history-toggle"
        aria-expanded={historyOpen}
        onClick={toggleHistory}
      >
        <Icon name="history" size={18} aria-hidden />
        {historyOpen ? t('settings.hideHistory') : t('settings.showHistory')}
      </button>
      {historyOpen ? (
        <SettingHistoryPanel
          history={history}
          historyLoading={historyLoading}
          historyError={historyError}
          historyCursor={historyCursor}
          onLoadMore={onLoadMore}
          definitionKey={definitionKey}
        />
      ) : null}
    </div>
  );
}

function SettingHistoryPanel({
  history,
  historyLoading,
  historyError,
  historyCursor,
  onLoadMore,
  definitionKey,
}: {
  history: SettingHistoryItem[];
  historyLoading: boolean;
  historyError: string | null;
  historyCursor: string | null;
  onLoadMore: () => void;
  definitionKey: string;
}) {
  const { t } = useTranslation();
  if (historyLoading && history.length === 0) {
    return <p role="status">{t('list.loading')}</p>;
  }
  if (history.length === 0) {
    if (historyError) {
      return (
        <p className="alert" role="alert">
          {historyError}
        </p>
      );
    }
    return <p className="hint">{t('settings.historyEmpty')}</p>;
  }
  return (
    <div className="history-panel">
      <ul className="history-list" aria-label={t('settings.historyFor', { key: definitionKey })}>
        {history.map((row) => (
          <li key={row.id} className="history-row">
            <span className="hint">{new Date(row.changedAt).toLocaleString()}</span>
            <span>
              {row.actorEmail ?? t('settings.unknownActor')}
              {row.secret ? (
                <span className="hint"> · {t('settings.historySecret')}</span>
              ) : (
                <span> · {row.value ?? t('settings.unset')}</span>
              )}
            </span>
          </li>
        ))}
        {historyCursor ? (
          <li>
            <button
              type="button"
              className="tonal btn--compact"
              onClick={onLoadMore}
              disabled={historyLoading}
            >
              {historyLoading ? t('list.loading') : t('settings.historyMore')}
            </button>
          </li>
        ) : null}
      </ul>
      {historyError ? (
        <p className="alert" role="alert">
          {historyError}
        </p>
      ) : null}
    </div>
  );
}
