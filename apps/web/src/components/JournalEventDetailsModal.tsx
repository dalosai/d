import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { AuditListItem } from '../api/audit-types';
import {
  additionalMetadataKeys,
  eventClientIp,
  eventUserAgent,
  formatMetadataValue,
  httpStatusBadgeClass,
  isServerSourced,
  metaNumber,
  metaString,
} from './journal-event-meta';
import { Modal } from './Modal';

function formatOccurredAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

function DetailRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) {
    return null;
  }
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

function MetadataSection({
  title,
  value,
}: {
  title: string;
  value: Record<string, unknown> | null;
}) {
  if (!value || Object.keys(value).length === 0) {
    return null;
  }
  return (
    <section className="journal-detail-section">
      <h3 className="journal-detail-section-title">{title}</h3>
      <dl className="journal-detail-kv">
        {Object.entries(value)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([key, entry]) => (
            <div key={key} className="journal-detail-kv-entry">
              <dt>{key}</dt>
              <dd>
                {typeof entry === 'object' && entry !== null ? (
                  <pre className="journal-detail-pre">{formatMetadataValue(entry)}</pre>
                ) : (
                  formatMetadataValue(entry)
                )}
              </dd>
            </div>
          ))}
      </dl>
    </section>
  );
}

function AdditionalMetadataSection({
  title,
  metadata,
}: {
  title: string;
  metadata: Record<string, unknown>;
}) {
  const keys = additionalMetadataKeys(metadata);
  if (keys.length === 0) {
    return null;
  }
  return (
    <section className="journal-detail-section">
      <h3 className="journal-detail-section-title">{title}</h3>
      <dl className="journal-detail-kv">
        {keys.map((key) => {
          const value = metadata[key];
          return (
            <div key={key} className="journal-detail-kv-entry">
              <dt>{key}</dt>
              <dd>
                {typeof value === 'object' && value !== null ? (
                  <pre className="journal-detail-pre">{formatMetadataValue(value)}</pre>
                ) : (
                  formatMetadataValue(value)
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

export function JournalEventDetailsModal({
  item,
  onClose,
}: {
  item: AuditListItem | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState<'idle' | 'copied'>('idle');

  useEffect(() => {
    if (!item) {
      setCopyState('idle');
    }
  }, [item]);

  if (!item) {
    return null;
  }

  const metadata = item.metadata;
  const method = metaString(metadata, 'method');
  const path = metaString(metadata, 'path');
  const statusCode = metaNumber(metadata, 'statusCode');
  const durationMs = metaNumber(metadata, 'durationMs');
  const requestId = metaString(metadata, 'requestId');
  const message = metaString(metadata, 'message');
  const serverOccurredAt = metaString(metadata, 'serverOccurredAt');
  const requestBlock =
    metadata.request && typeof metadata.request === 'object' && !Array.isArray(metadata.request)
      ? (metadata.request as Record<string, unknown>)
      : null;
  const responseBlock =
    metadata.response && typeof metadata.response === 'object' && !Array.isArray(metadata.response)
      ? (metadata.response as Record<string, unknown>)
      : null;
  const errorBlock =
    metadata.error && typeof metadata.error === 'object' && !Array.isArray(metadata.error)
      ? (metadata.error as Record<string, unknown>)
      : null;

  const actorLabel = isServerSourced(item)
    ? t('journal.details.serverSource')
    : (item.actorEmail ?? item.actorUserId ?? t('journal.details.unknownActor'));

  const rawJson = JSON.stringify(item, null, 2);

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(rawJson);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('idle');
    }
  };

  return (
    <Modal
      open
      title={t('journal.details.title')}
      onClose={onClose}
      panelClassName="modal-panel--journal-details"
    >
      <dl className="journal-detail-overview">
        <DetailRow label={t('journal.details.action')} value={item.action} />
        <DetailRow
          label={t('journal.details.timestamp')}
          value={formatOccurredAt(item.occurredAt)}
        />
        {serverOccurredAt ? (
          <DetailRow
            label={t('journal.details.serverTimestamp')}
            value={formatOccurredAt(serverOccurredAt)}
          />
        ) : null}
        <DetailRow label={t('journal.details.actor')} value={actorLabel} />
        <DetailRow label={t('journal.details.objectType')} value={item.objectType} />
        <DetailRow label={t('journal.details.objectId')} value={item.objectId} />
        <DetailRow label={t('journal.details.clientIp')} value={eventClientIp(item)} />
        <DetailRow label={t('journal.details.userAgent')} value={eventUserAgent(item)} />
        <DetailRow label={t('journal.details.requestId')} value={requestId} />
        {method || path ? (
          <DetailRow
            label={t('journal.details.http')}
            value={[method, path].filter(Boolean).join(' ')}
          />
        ) : null}
        {statusCode !== null ? (
          <>
            <dt>{t('journal.details.statusCode')}</dt>
            <dd>
              <span className={httpStatusBadgeClass(statusCode)}>{statusCode}</span>
            </dd>
          </>
        ) : null}
        {durationMs !== null ? (
          <DetailRow
            label={t('journal.details.duration')}
            value={t('journal.details.durationMs', { ms: durationMs })}
          />
        ) : null}
        <DetailRow label={t('journal.details.message')} value={message} />
      </dl>

      <MetadataSection title={t('journal.details.requestSection')} value={requestBlock} />
      <MetadataSection title={t('journal.details.responseSection')} value={responseBlock} />
      <MetadataSection title={t('journal.details.errorSection')} value={errorBlock} />
      <AdditionalMetadataSection
        title={t('journal.details.additionalSection')}
        metadata={metadata}
      />

      <details className="journal-detail-raw">
        <summary>{t('journal.details.rawJson')}</summary>
        <pre className="journal-detail-pre journal-detail-pre--raw">{rawJson}</pre>
        <button type="button" className="tonal journal-detail-copy" onClick={() => void copyJson()}>
          {copyState === 'copied'
            ? t('journal.details.copyJsonDone')
            : t('journal.details.copyJson')}
        </button>
      </details>
    </Modal>
  );
}
