import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import { Sequelize } from 'sequelize-typescript';
import {
  SERVER_SETTINGS,
  getSetting,
  maskSecret,
  validateSettingValue,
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

@Injectable()
export class SettingsService {
  constructor(
    @InjectModel(SettingValue) private readonly values: typeof SettingValue,
    @InjectModel(SettingsMeta) private readonly meta: typeof SettingsMeta,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {}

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
    return this.snapshot();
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
