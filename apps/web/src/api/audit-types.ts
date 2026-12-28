import type { CursorPage } from '@cryptoarm/contracts';

export interface AuditListItem {
  id: string;
  occurredAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  action: string;
  objectType: string | null;
  objectId: string | null;
  ip: string | null;
  userAgent: string | null;
  metadata: Record<string, unknown>;
}

export type AuditListPage = CursorPage<AuditListItem>;

export interface JournalListFilters {
  action?: string;
  actor?: string;
  objectType?: string;
  from?: string;
  to?: string;
}
