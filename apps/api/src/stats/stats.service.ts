import {
  BadGatewayException,
  GatewayTimeoutException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/sequelize';
import {
  CERT_STORES,
  emptyCertStoreCounts,
  emptyRoleCounts,
  hasPermission,
  type CertStore,
  type DashboardRecentEvent,
  type DashboardServerLinkState,
  type DashboardStats,
  type Role,
} from '@cryptoarm/contracts';
import { fn, col, Op } from 'sequelize';
import type { AccessTokenPayload } from '../auth/auth.types';
import { AuditEvent } from '../database/models/audit-event.model';
import { CertificateMetadata } from '../database/models/certificate-metadata.model';
import { User } from '../database/models/user.model';
import { CERTIFICATE_EXPIRY_WARNING_DAYS } from '../certificates/certificate-expiry';
import { AppConfigService } from '../config/app-config.service';
import { SettingsService } from '../settings/settings.service';
import { SERVER_MANAGEMENT } from '../server-management/server-management.tokens';
import type { ServerManagement } from '@cryptoarm/contracts';
import { ServerNotConfiguredException } from '../server-management/server-not-configured.error';

const MS_PER_DAY = 86_400_000;
const SERVER_PROBE_TIMEOUT_MS = 3_000;
const RECENT_EVENTS_LIMIT = 10;

@Injectable()
export class StatsService {
  private readonly logger = new Logger(StatsService.name);

  constructor(
    @InjectModel(CertificateMetadata)
    private readonly certificates: typeof CertificateMetadata,
    @InjectModel(AuditEvent) private readonly auditEvents: typeof AuditEvent,
    @InjectModel(User) private readonly users: typeof User,
    private readonly settings: SettingsService,
    private readonly config: AppConfigService,
    @Inject(SERVER_MANAGEMENT) private readonly server: ServerManagement,
  ) {}

  async snapshot(actor: AccessTokenPayload): Promise<DashboardStats> {
    const role = actor.role;
    const generatedAt = new Date().toISOString();
    const stats: DashboardStats = { generatedAt };

    if (hasPermission(role, 'certificates.read')) {
      stats.certificates = await this.certificateCounts();
    }
    if (hasPermission(role, 'journal.read')) {
      stats.journal = await this.journalCounts();
      stats.recentEvents = await this.recentEvents();
    }
    if (hasPermission(role, 'settings.read')) {
      const snapshot = await this.settings.snapshot();
      stats.settings = { revision: snapshot.revision };
      stats.server = await this.serverBlock();
    }
    if (hasPermission(role, 'users.manage')) {
      stats.users = await this.userCounts();
    }

    return stats;
  }

  private async certificateCounts(): Promise<NonNullable<DashboardStats['certificates']>> {
    const now = new Date();
    const warningEnd = new Date(now.getTime() + CERTIFICATE_EXPIRY_WARNING_DAYS * MS_PER_DAY);

    const [total, expiringWithin30Days, expired, revoked, grouped] = await Promise.all([
      this.certificates.count({ where: { revokedAt: null } }),
      this.certificates.count({
        where: {
          revokedAt: null,
          notAfter: { [Op.gt]: now, [Op.lte]: warningEnd },
        },
      }),
      this.certificates.count({
        where: {
          revokedAt: null,
          notAfter: { [Op.lte]: now },
        },
      }),
      this.certificates.count({ where: { revokedAt: { [Op.ne]: null } } }),
      this.certificates
        .findAll({
          attributes: ['store', [fn('COUNT', col('id')), 'count']],
          where: { revokedAt: null },
          group: ['store'],
          raw: true,
        })
        .then((rows) => rows as unknown as Array<{ store: CertStore; count: string }>),
    ]);

    const byStore = emptyCertStoreCounts();
    for (const row of grouped) {
      if (CERT_STORES.includes(row.store)) {
        byStore[row.store] = Number(row.count) || 0;
      }
    }

    return {
      total,
      byStore,
      expiringWithin30Days,
      expired,
      revoked,
    };
  }

  private async journalCounts(): Promise<NonNullable<DashboardStats['journal']>> {
    const now = Date.now();
    const dayAgo = new Date(now - MS_PER_DAY);
    const weekAgo = new Date(now - 7 * MS_PER_DAY);

    const [last24Hours, last7Days] = await Promise.all([
      this.auditEvents.count({ where: { occurredAt: { [Op.gte]: dayAgo } } }),
      this.auditEvents.count({ where: { occurredAt: { [Op.gte]: weekAgo } } }),
    ]);

    return { last24Hours, last7Days };
  }

  private async recentEvents(): Promise<DashboardRecentEvent[]> {
    const rows = await this.auditEvents.findAll({
      order: [
        ['occurredAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: RECENT_EVENTS_LIMIT,
    });
    return rows.map((row) => ({
      id: row.id,
      occurredAt: row.occurredAt.toISOString(),
      actorUserId: row.actorUserId,
      actorEmail: row.actorEmail,
      action: row.action,
      objectType: row.objectType,
      objectId: row.objectId,
      ip: row.ip,
      userAgent: row.userAgent,
      metadata: { ...row.metadata },
    }));
  }

  private async userCounts(): Promise<NonNullable<DashboardStats['users']>> {
    const [total, active, grouped] = await Promise.all([
      this.users.count(),
      this.users.count({ where: { disabledAt: null } }),
      this.users
        .findAll({
          attributes: ['role', [fn('COUNT', col('id')), 'count']],
          group: ['role'],
          raw: true,
        })
        .then((rows) => rows as unknown as Array<{ role: Role; count: string }>),
    ]);

    const byRole = emptyRoleCounts();
    for (const row of grouped) {
      if (row.role === 'ADMIN' || row.role === 'OPERATOR') {
        byRole[row.role] = Number(row.count) || 0;
      }
    }

    return { total, active, byRole };
  }

  private serverConfigured(): boolean {
    const env = this.config.env;
    return Boolean(env.CRYPTOARM_SERVER_URL && env.MANAGEMENT_TOKEN);
  }

  private async serverBlock(): Promise<NonNullable<DashboardStats['server']>> {
    const configured = this.serverConfigured();
    if (!configured) {
      return {
        configured: false,
        linkState: 'unconfigured',
        appliedRevision: null,
      };
    }

    try {
      const appliedRevision = await this.probeAppliedRevision();
      return {
        configured: true,
        linkState: 'reachable',
        appliedRevision,
      };
    } catch (error) {
      if (error instanceof ServerNotConfiguredException) {
        return {
          configured: false,
          linkState: 'unconfigured',
          appliedRevision: null,
        };
      }
      this.logger.debug(
        'КриптоАРМ Server probe failed',
        error instanceof Error ? error.message : error,
      );
      const linkState: DashboardServerLinkState = 'unreachable';
      return {
        configured: true,
        linkState,
        appliedRevision: null,
      };
    }
  }

  private async probeAppliedRevision(): Promise<number | null> {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        this.server.pullAppliedRevision(),
        new Promise<never>((_, reject) => {
          timeout = setTimeout(
            () => reject(new GatewayTimeoutException('Server probe timed out')),
            SERVER_PROBE_TIMEOUT_MS,
          );
        }),
      ]);
    } catch (error) {
      if (error instanceof BadGatewayException || error instanceof GatewayTimeoutException) {
        throw error;
      }
      throw new BadGatewayException('Server probe failed');
    } finally {
      if (timeout !== undefined) {
        clearTimeout(timeout);
      }
    }
  }
}
