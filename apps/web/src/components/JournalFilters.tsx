import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { JournalListFilters } from '../api/audit-types';
import { Icon } from './Icon';

export const JOURNAL_FILTER_DEBOUNCE_MS = 300;

export const emptyJournalFilters = (): JournalListFilters => ({});

export function serializeJournalFilters(filters: JournalListFilters): string {
  return JSON.stringify({
    action: filters.action?.trim() ?? '',
    actor: filters.actor?.trim() ?? '',
    objectType: filters.objectType?.trim() ?? '',
    from: filters.from?.trim() ?? '',
    to: filters.to?.trim() ?? '',
  });
}

interface JournalFiltersProps {
  value: JournalListFilters;
  onChange: (filters: JournalListFilters) => void;
  onCommittedChange: (filters: JournalListFilters) => void;
}

export function JournalFilters({ value, onChange, onCommittedChange }: JournalFiltersProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    const timer = window.setTimeout(() => onCommittedChange(draft), JOURNAL_FILTER_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, onCommittedChange]);

  const update = (patch: Partial<JournalListFilters>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onChange(next);
  };

  return (
    <fieldset className="journal-filters filter-panel">
      <legend className="sr-only">{t('journal.filtersLegend')}</legend>
      <label>
        {t('journal.search')}
        <span className="input-with-icon">
          <Icon name="search" size={20} className="input-icon" aria-hidden />
          <input
            type="search"
            value={draft.action ?? ''}
            onChange={(event) => update({ action: event.target.value })}
            autoComplete="off"
          />
        </span>
      </label>
      <label>
        {t('journal.filterActor')}
        <input
          type="search"
          value={draft.actor ?? ''}
          onChange={(event) => update({ actor: event.target.value })}
          autoComplete="off"
        />
      </label>
      <label>
        {t('journal.filterObjectType')}
        <input
          type="search"
          value={draft.objectType ?? ''}
          onChange={(event) => update({ objectType: event.target.value })}
          autoComplete="off"
        />
      </label>
      <label>
        {t('journal.filterFrom')}
        <input
          type="datetime-local"
          value={draft.from ?? ''}
          onChange={(event) => update({ from: event.target.value })}
        />
      </label>
      <label>
        {t('journal.filterTo')}
        <input
          type="datetime-local"
          value={draft.to ?? ''}
          onChange={(event) => update({ to: event.target.value })}
        />
      </label>
    </fieldset>
  );
}
