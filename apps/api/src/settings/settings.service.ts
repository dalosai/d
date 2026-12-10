import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import { EventEmitter } from 'node:events';
import { Sequelize } from 'sequelize-typescript';
import {
  SERVER_SETTINGS,
  getSetting,
  maskSecret,
  validateSettingValue,
  type EffectiveConfig,
  type SettingDefinition,
} from '@cryptoarm/contracts';
import { SettingValue } from '../database/models/setting-value.model';
import { SettingsMeta } from '../database/models/settings-meta.model';

export interface SettingItem {
  key: string;
  value: string;
  secret: boolean;
}

export interface SettingsSnapshot {
  revision: number;
  items: SettingItem[];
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
  private readonly revisionEvents = new EventEmitter();

  constructor(
    @InjectModel(SettingValue) private readonly values: typeof SettingValue,
    @InjectModel(SettingsMeta) private readonly meta: typeof SettingsMeta,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

  onModuleDestroy(): void {
    this.revisionEvents.removeAllListeners();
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
    return { key, value: row?.value ?? definition.defaultValue ?? '' };
  }

  async write(key: string, value: string): Promise<SettingsSnapshot> {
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
      await this.values.upsert({ key, value: stored }, { transaction });
      current.revision = String(BigInt(current.revision) + 1n);
      await current.save({ transaction });
    });
    const next = await this.snapshot();
    this.revisionEvents.emit('change', next.revision);
    return next;
  }

  async effectiveConfig(): Promise<EffectiveConfig> {
    const [stored, revision] = await Promise.all([this.values.findAll(), this.revision()]);
    const values: Record<string, string> = {};
    for (const row of stored) {
      values[row.key] = row.value;
    }
    return {
      revision,
      values,
      restartRequired: RESTART_REQUIRED_KEYS,
      entrypointRequired: ENTRYPOINT_REQUIRED_KEYS,
    };
  }

  async waitForConfigChange(sinceRevision: number, signal?: AbortSignal): Promise<EffectiveConfig> {
    const current = await this.effectiveConfig();
    if (current.revision > sinceRevision) {
      return current;
    }
    return new Promise<EffectiveConfig>((resolve, reject) => {
      let settled = false;
      const finish = (config: EffectiveConfig) => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        resolve(config);
      };

      const onChange = async (revision: number) => {
        if (revision <= sinceRevision) {
          return;
        }
        finish(await this.effectiveConfig());
      };

      const onTimeout = () => {
        void this.effectiveConfig().then(finish);
      };

      const onAbort = () => {
        if (settled) {
          return;
        }
        settled = true;
        cleanup();
        reject(signal?.reason ?? new Error('Aborted'));
      };

      const cleanup = () => {
        clearTimeout(timer);
        this.revisionEvents.off('change', onChange);
        signal?.removeEventListener('abort', onAbort);
      };

      const timer = setTimeout(onTimeout, CONFIG_LONG_POLL_MS);
      this.revisionEvents.on('change', onChange);
      signal?.addEventListener('abort', onAbort, { once: true });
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
    const raw = stored ?? definition.defaultValue ?? '';
    return {
      key: definition.key,
      secret: definition.secret,
      value: definition.secret ? maskSecret(raw) : raw,
    };
  }

  private async revision(): Promise<number> {
    const row = await this.meta.findByPk(1);
    return Number(row?.revision ?? 0);
  }
}
