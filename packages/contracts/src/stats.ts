import { z } from 'zod';
import { ROLES } from './auth';
import { CERT_STORES } from './management';

export const DASHBOARD_SERVER_LINK_STATES = ['unconfigured', 'reachable', 'unreachable'] as const;
export type DashboardServerLinkState = (typeof DASHBOARD_SERVER_LINK_STATES)[number];

const certStoreCountsSchema = z.object({
  ROOT: z.number().int().nonnegative(),
  CA: z.number().int().nonnegative(),
  MY: z.number().int().nonnegative(),
});

export const dashboardRecentEventSchema = z.object({
  id: z.string().uuid(),
  occurredAt: z.string(),
  actorUserId: z.string().uuid().nullable(),
  actorEmail: z.string().nullable(),
  action: z.string(),
  objectType: z.string().nullable(),
  objectId: z.string().nullable(),
  ip: z.string().nullable(),
  userAgent: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()),
});
export type DashboardRecentEvent = z.infer<typeof dashboardRecentEventSchema>;

export const dashboardStatsSchema = z.object({
  generatedAt: z.string(),
  certificates: z
    .object({
      total: z.number().int().nonnegative(),
      byStore: certStoreCountsSchema,
      expiringWithin30Days: z.number().int().nonnegative(),
      expired: z.number().int().nonnegative(),
      revoked: z.number().int().nonnegative(),
    })
    .optional(),
  journal: z
    .object({
      last24Hours: z.number().int().nonnegative(),
      last7Days: z.number().int().nonnegative(),
    })
    .optional(),
  settings: z
    .object({
      revision: z.number().int().nonnegative(),
    })
    .optional(),
  server: z
    .object({
      configured: z.boolean(),
      linkState: z.enum(DASHBOARD_SERVER_LINK_STATES),
      appliedRevision: z.number().int().nonnegative().nullable(),
    })
    .optional(),
  users: z
    .object({
      total: z.number().int().nonnegative(),
      active: z.number().int().nonnegative(),
      byRole: z.object({
        ADMIN: z.number().int().nonnegative(),
        OPERATOR: z.number().int().nonnegative(),
      }),
    })
    .optional(),
  recentEvents: z.array(dashboardRecentEventSchema).optional(),
});

export type DashboardStats = z.infer<typeof dashboardStatsSchema>;

export function emptyCertStoreCounts(): Record<(typeof CERT_STORES)[number], number> {
  return { ROOT: 0, CA: 0, MY: 0 };
}

export function emptyRoleCounts(): Record<(typeof ROLES)[number], number> {
  return { ADMIN: 0, OPERATOR: 0 };
}
