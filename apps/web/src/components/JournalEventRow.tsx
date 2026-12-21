import type { AuditListItem } from '../api/audit-types';
import { Icon } from './Icon';

function formatOccurredAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

export function JournalEventRow({ item }: { item: AuditListItem }) {
  const occurred = formatOccurredAt(item.occurredAt);
  const actor = item.actorEmail ?? item.actorUserId;
  const metaParts = [actor, item.objectType, item.objectId, occurred].filter(Boolean);

  return (
    <article className="resource journal-row">
      <p className="journal-action">
        <Icon name="description" size={18} aria-hidden />
        <code>{item.action}</code>
      </p>
      {metaParts.length > 0 ? <p className="hint journal-meta">{metaParts.join(' · ')}</p> : null}
    </article>
  );
}
