import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectConnection, InjectModel } from '@nestjs/sequelize';
import { createHash } from 'node:crypto';
import { Op } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import {
  SERVER_SETTINGS,
  clampPageLimit,
  getSetting,
  maskSecret,
  validateSettingValue,
  type CursorPage,
  type SettingDefinition,
} from '@cryptoarm/contracts';
import { SettingChange } from '../database/models/setting-change.model';
import { SettingValue } from '../database/models/setting-value.model';
import { SettingsMeta } from '../database/models/settings-meta.model';

export interface SettingActor {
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

@Injectable()
export class SettingsService {
  constructor(
    @InjectModel(SettingValue) private readonly values: typeof SettingValue,
    @InjectModel(SettingsMeta) private readonly meta: typeof SettingsMeta,
    @InjectModel(SettingChange) private readonly changes: typeof SettingChange,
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
      await this.values.upsert({ key, value: stored }, { transaction });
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
          valueHash: definition.secret ? hashSettingValue(stored) : null,
        },
        { transaction },
      );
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

function hashSettingValue(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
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
