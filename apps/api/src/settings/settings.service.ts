import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import {
  SERVER_SETTINGS,
  clampPageLimit,
  getSetting,
  maskSecret,
  validateSettingValue,
  type CursorPage,
  type EffectiveConfig,
  type SettingDefinition,
} from '@cryptoarm/contracts';
import type { AuditClientContext } from '../audit/audit-request-context';
import { auditClientFields } from '../audit/audit-request-context';
import { AUDIT_RECORDER, type AuditRecorder } from '../audit/audit-recorder';
import { SettingChange } from '../database/models/setting-change.model';
import { SettingValue } from '../database/models/setting-value.model';
import { SettingsMeta } from '../database/models/settings-meta.model';
import { SettingsEncryptionService } from './settings-encryption.service';
import type { SettingsRevisionChange } from './settings-revision-notify';
import { SettingsRevisionNotifyService } from './settings-revision-notify.service';

export interface SettingActor extends AuditClientContext {
  actorUserId: string;
  actorEmail: string;
}

export interface SettingItem {
  key: string;
  value: string;
  secret: boolean;
}

export interface SettingsSnapshot {
  revision: number;
  items: SettingItem[];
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

export interface ConfigPollAbort {
  onAbort: (handler: () => void) => () => void;
}

const CONFIG_LONG_POLL_MS = 30_000;

const RESTART_REQUIRED_KEYS = SERVER_SETTINGS.filter((item) => item.apply === 'restart').map(
  (item) => item.key,
);
const ENTRYPOINT_REQUIRED_KEYS = SERVER_SETTINGS.filter((item) => item.apply === 'entrypoint').map(
  (item) => item.key,
);

@Injectable()
export class SettingsService implements OnModuleDestroy {
  private readonly pendingPollTimers = new Set<NodeJS.Timeout>();

  constructor(
    @InjectModel(SettingValue) private readonly values: typeof SettingValue,
    @InjectModel(SettingsMeta) private readonly meta: typeof SettingsMeta,
    @InjectModel(SettingChange) private readonly changes: typeof SettingChange,
    @InjectConnection() private readonly sequelize: Sequelize,
    @Inject(AUDIT_RECORDER) private readonly audit: AuditRecorder,
    private readonly encryption: SettingsEncryptionService,
    private readonly revisionNotify: SettingsRevisionNotifyService,
  ) {}

  onModuleDestroy(): void {
    for (const timer of this.pendingPollTimers) {
      clearTimeout(timer);
    }
    this.pendingPollTimers.clear();
  }

  async snapshot(): Promise<SettingsSnapshot> {
    const [stored, revision] = await Promise.all([this.values.findAll(), this.revision()]);
    const byKey = new Map(stored.map((row) => [row.key, row.value]));
    return {
      revision,
      items: SERVER_SETTINGS.map((definition) =>
        this.present(definition, byKey.get(definition.key)),
      ),
    };
  }

  async reveal(key: string): Promise<{ key: string; value: string }> {
    const definition = this.known(key);
    if (!definition.secret) {
      throw new NotFoundException();
    }
    const row = await this.values.findByPk(key);
    return {
      key,
      value: this.plaintextSecret(row?.value, definition.defaultValue),
    };
  }

  async history(
    key: string,
    rawLimit: unknown,
    rawCursor: unknown,
  ): Promise<CursorPage<SettingHistoryItem>> {
    this.known(key);
    const limit = clampPageLimit(rawLimit);
    const cursor = decodeHistoryCursor(rawCursor);
    const where = cursor
      ? {
          settingKey: key,
          [Op.or]: [
            { changedAt: { [Op.lt]: cursor.changedAt } },
            { changedAt: cursor.changedAt, id: { [Op.lt]: cursor.id } },
          ],
        }
      : { settingKey: key };
    const rows = await this.changes.findAll({
      where,
      order: [
        ['changedAt', 'DESC'],
        ['id', 'DESC'],
      ],
      limit: limit + 1,
    });
    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    return {
      items: page.map((row) => toHistoryItem(row)),
      nextCursor: rows.length > limit && last ? encodeHistoryCursor(last) : null,
    };
  }

  async write(key: string, value: string, actor: SettingActor): Promise<SettingsSnapshot> {
    const definition = this.known(key);
    if (definition.secret && value.trim() === '') {
      return this.snapshot();
    }
    const check = validateSettingValue(definition, value);
    if (!check.ok) {
      throw new BadRequestException(check.code);
    }
    const stored = value.trim();
    await this.sequelize.transaction(async (transaction) => {
      const current = await this.meta.findByPk(1, {
        transaction,
        lock: transaction.LOCK.UPDATE,
      });
      if (!current) {
        throw new BadRequestException('Settings revision is missing');
      }
      const persisted = definition.secret ? this.encryption.encryptSecret(stored) : stored;
      await this.values.upsert({ key, value: persisted }, { transaction });
      current.revision = String(BigInt(current.revision) + 1n);
      await current.save({ transaction });
      await this.changes.create(
        {
          changedAt: new Date(),
          actorUserId: actor.actorUserId,
          actorEmail: actor.actorEmail,
          settingKey: key,
          secret: definition.secret,
          value: definition.secret ? null : stored,
          valueHash: definition.secret ? this.encryption.hashSecretForAudit(stored) : null,
        },
        { transaction },
      );
      await this.audit.record(
        {
          action: 'settings.update',
          actorUserId: actor.actorUserId,
          actorEmail: actor.actorEmail,
          objectType: 'setting',
          objectId: key,
          metadata: { secret: definition.secret },
          ...auditClientFields(actor),
        },
        { transaction },
      );
      const nextRevision = Number(current.revision);
      await this.revisionNotify.notifyInTransaction(transaction, nextRevision);
    });
    return this.snapshot();
  }

  async effectiveConfig(): Promise<EffectiveConfig> {
    const [stored, revision] = await Promise.all([this.values.findAll(), this.revision()]);
    const values: Record<string, string> = {};
    for (const row of stored) {
      const definition = getSetting(row.key);
      values[row.key] =
        definition?.secret === true
          ? this.plaintextSecret(row.value, definition.defaultValue)
          : row.value;
    }
    return {
      revision,
      values,
      restartRequired: RESTART_REQUIRED_KEYS,
      entrypointRequired: ENTRYPOINT_REQUIRED_KEYS,
    };
  }

  waitForConfigChange(sinceRevision: number, abort?: ConfigPollAbort): Promise<EffectiveConfig> {
    return new Promise<EffectiveConfig>((resolve, reject) => {
      let settled = false;
      let timer: NodeJS.Timeout | undefined;
      let abortCleanup: (() => void) | undefined;

      const cleanup = () => {
        if (timer !== undefined) {
          clearTimeout(timer);
          this.pendingPollTimers.delete(timer);
          timer = undefined;
        }
        this.revisionNotify.off('change', onChange);
        abortCleanup?.();
        abortCleanup = undefined;
      };

      const finish = (config: EffectiveConfig) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(config);
      };

      const fail = (error: unknown) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(error);
      };

      const onChange = (revision: SettingsRevisionChange) => {
        if (typeof revision === 'number' && revision <= sinceRevision) {
          return;
        }
        void this.effectiveConfig()
          .then((current) => {
            if (current.revision <= sinceRevision) {
              return;
            }
            finish(current);
          })
          .catch(fail);
      };

      const onTimeout = () => {
        void this.effectiveConfig().then(finish).catch(fail);
      };

      this.revisionNotify.on('change', onChange);

      if (abort) {
        abortCleanup = abort.onAbort(() => {
          fail(new Error('Aborted'));
        });
      }

      void this.effectiveConfig()
        .then((current) => {
          if (current.revision > sinceRevision) {
            finish(current);
            return;
          }
          timer = setTimeout(onTimeout, CONFIG_LONG_POLL_MS);
          this.pendingPollTimers.add(timer);
        })
        .catch(fail);
    });
  }

  private known(key: string): SettingDefinition {
    const definition = getSetting(key);
    if (!definition) {
      throw new BadRequestException('Unknown setting');
    }
    return definition;
  }

  private present(definition: SettingDefinition, stored: string | undefined): SettingItem {
    if (definition.secret) {
      const material = stored ?? definition.defaultValue ?? '';
      return {
        key: definition.key,
        secret: true,
        value: maskSecret(material),
      };
    }
    return {
      key: definition.key,
      secret: false,
      value: stored ?? definition.defaultValue ?? '',
    };
  }

  private plaintextSecret(stored: string | undefined, defaultValue?: string): string {
    if (stored === undefined) {
      return defaultValue ?? '';
    }
    return this.encryption.decryptSecret(stored);
  }

  private async revision(): Promise<number> {
    const row = await this.meta.findByPk(1);
    return Number(row?.revision ?? 0);
  }
}

function toHistoryItem(row: SettingChange): SettingHistoryItem {
  return {
    id: row.id,
    changedAt: row.changedAt.toISOString(),
    actorUserId: row.actorUserId,
    actorEmail: row.actorEmail,
    key: row.settingKey,
    secret: row.secret,
    value: row.secret ? null : row.value,
    valueHash: row.secret ? row.valueHash : null,
  };
}

function encodeHistoryCursor(row: SettingChange): string {
  const payload = JSON.stringify({ t: row.changedAt.toISOString(), id: row.id });
  return Buffer.from(payload, 'utf8').toString('base64url');
}

function decodeHistoryCursor(raw: unknown): { changedAt: Date; id: string } | null {
  if (raw === undefined || raw === null || raw === '') {
    return null;
  }
  if (typeof raw !== 'string') {
    throw new BadRequestException('Invalid cursor');
  }
  try {
    const parsed = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8')) as {
      t?: string;
      id?: string;
    };
    if (
      typeof parsed.t !== 'string' ||
      typeof parsed.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(parsed.id)
    ) {
      throw new Error('invalid');
    }
    return { changedAt: new Date(parsed.t), id: parsed.id };
  } catch {
    throw new BadRequestException('Invalid cursor');
  }
}
