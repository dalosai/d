import { CERT_STORES } from '@cryptoarm/contracts';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { SEARCH_DEBOUNCE_MS } from './InfiniteList';
import { Icon } from './Icon';

export type CertificateListFilters = {
  store: '' | (typeof CERT_STORES)[number];
  q: string;
};

export function emptyCertificateListFilters(): CertificateListFilters {
  return { store: '', q: '' };
}

export function serializeCertificateListFilters(filters: CertificateListFilters): string {
  return JSON.stringify({
    store: filters.store,
    q: filters.q.trim(),
  });
}

interface CertificateListFiltersProps {
  value: CertificateListFilters;
  onChange: (filters: CertificateListFilters) => void;
  onCommittedChange: (filters: CertificateListFilters) => void;
}

export function CertificateListFiltersBar({
  value,
  onChange,
  onCommittedChange,
}: CertificateListFiltersProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    const timer = window.setTimeout(() => onCommittedChange(draft), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [draft, onCommittedChange]);

  const update = (patch: Partial<CertificateListFilters>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onChange(next);
  };

  return (
    <fieldset className="certificate-list-filters filter-panel">
      <legend className="sr-only">{t('certificates.filtersLegend')}</legend>
      <label>
        <span className="field-label-row">
          <Icon name="filter_list" size={18} aria-hidden />
          {t('certificates.filterStore')}
        </span>
        <select
          aria-label={t('certificates.filterStore')}
          value={draft.store}
          onChange={(event) =>
            update({ store: event.target.value as CertificateListFilters['store'] })
          }
        >
          <option value="">{t('certificates.filterStoreAll')}</option>
          {CERT_STORES.map((store) => (
            <option key={store} value={store}>
              {t(`certificates.stores.${store}`)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t('certificates.search')}
        <span className="input-with-icon">
          <Icon name="search" size={20} className="input-icon" aria-hidden />
          <input
            type="search"
            value={draft.q}
            onChange={(event) => update({ q: event.target.value })}
            autoComplete="off"
          />
        </span>
      </label>
    </fieldset>
  );
}
