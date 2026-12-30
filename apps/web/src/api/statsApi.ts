import type { DashboardStats } from '@cryptoarm/contracts';
import { apiSend } from './client';

type StatsCall = { token?: string | null; signal?: AbortSignal };

export const statsApi = {
  get: ({ token, signal }: StatsCall = {}) =>
    apiSend<DashboardStats>('/api/stats', { token, signal }),
};
