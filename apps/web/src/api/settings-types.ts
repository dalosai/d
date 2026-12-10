import type { CursorPage } from '@cryptoarm/contracts';

export interface SettingSnapshotItem {
  key: string;
  value: string;
  secret: boolean;
}

export interface SettingsSnapshot {
  revision: number;
  items: SettingSnapshotItem[];
}

export interface SettingHistoryItem {
  id: string;
  changedAt: string;
  actorUserId: string | null;
  actorEmail: string | null;
  key: string;
  secret: boolean;
  value: string | null;
  valueHash: string | null;
}

export type SettingHistoryPage = CursorPage<SettingHistoryItem>;

export interface RevealedSecret {
  key: string;
  value: string;
}
