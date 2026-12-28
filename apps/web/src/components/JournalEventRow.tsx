import type { AuditListItem } from '../api/audit-types';
import { useTranslation } from 'react-i18next';
import { eventClientIp, httpStatusBadgeClass, metaNumber, metaString } from './journal-event-meta';
import { Icon } from './Icon';

function formatOccurredAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

export function JournalEventRow({
  item,
  onOpenDetails,
}: {
  item: AuditListItem;
  onOpenDetails: () => void;
}) {
  const { t } = useTranslation();
  const occurred = formatOccurredAt(item.occurredAt);
  const actor = item.actorEmail ?? item.actorUserId;
  const metaParts = [actor, item.objectType, item.objectId, occurred].filter(Boolean);

  const method = metaString(item.metadata, 'method');
  const path = metaString(item.metadata, 'path');
  const statusCode = metaNumber(item.metadata, 'statusCode');
  const durationMs = metaNumber(item.metadata, 'durationMs');
  const clientIp = eventClientIp(item);

  const openFromRow = () => {
    onOpenDetails();
  };

  return (
    <article
      className="resource journal-row journal-row--interactive"
      onClick={openFromRow}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          openFromRow();
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className="journal-row-head">
        <p className="journal-action">
          <Icon name="description" size={18} aria-hidden />
          <code>{item.action}</code>
        </p>
        <button
          type="button"
          className="tonal journal-details-btn"
          onClick={(event) => {
            event.stopPropagation();
            onOpenDetails();
          }}
        >
          {t('journal.details.open')}
        </button>
      </div>
      {method || path || statusCode !== null || durationMs !== null || clientIp ? (
        <JournalRowBadges
          method={method}
          path={path}
          statusCode={statusCode}
          durationMs={durationMs}
          clientIp={clientIp}
          t={t}
        />
      ) : null}
      {metaParts.length > 0 ? <p className="hint journal-meta">{metaParts.join(' · ')}</p> : null}
    </article>
  );
}

function JournalRowBadges({
  method,
  path,
  statusCode,
  durationMs,
  clientIp,
  t,
}: {
  method: string | null;
  path: string | null;
  statusCode: number | null;
  durationMs: number | null;
  clientIp: string | null;
  t: (key: string, options?: { ms: number }) => string;
}) {
  return (
    <div className="badges journal-row-badges">
      {method && path ? (
        <span className="badge">
          <span className="journal-badge-method">{method}</span> {path}
        </span>
      ) : null}
      {method && !path ? <span className="badge">{method}</span> : null}
      {!method && path ? <span className="badge">{path}</span> : null}
      {statusCode !== null ? (
        <span className={httpStatusBadgeClass(statusCode)}>{statusCode}</span>
      ) : null}
      {durationMs !== null ? (
        <span className="badge">{t('journal.details.durationMs', { ms: durationMs })}</span>
      ) : null}
      {clientIp ? <span className="badge">{clientIp}</span> : null}
    </div>
  );
}
