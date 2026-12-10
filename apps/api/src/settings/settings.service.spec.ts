import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import type { Sequelize } from 'sequelize-typescript';
import type { SettingChange } from '../database/models/setting-change.model';
import type { SettingValue } from '../database/models/setting-value.model';
import type { SettingsMeta } from '../database/models/settings-meta.model';
import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  const values = new Map<string, { key: string; value: string }>();
  const historyRows: Array<Record<string, unknown>> = [];
  let revision = '0';
  const metaRow = {
    get revision() {
      return revision;
    },
    set revision(value: string) {
      revision = value;
    },
    save: async () => metaRow,
  };

  const valueModel = {
    findAll: jest.fn(async () => [...values.values()]),
    findByPk: jest.fn(async (key: string) => values.get(key) ?? null),
    upsert: jest.fn(async (row: { key: string; value: string }) => {
      values.set(row.key, row);
      return [row];
    }),
  };
  const metaModel = {
    findByPk: jest.fn(async () => metaRow),
  };
  const changeModel = {
    create: jest.fn(async (row: Record<string, unknown>) => {
      historyRows.push(row);
      return row;
    }),
    findAll: jest.fn(async () => []),
  };
  const sequelize = {
    transaction: async <T>(work: (transaction: { LOCK: { UPDATE: string } }) => Promise<T>) =>
      work({ LOCK: { UPDATE: 'UPDATE' } }),
  };
  const actor = { actorUserId: 'user-id', actorEmail: 'admin@example.com' };
  const service = new SettingsService(
    valueModel as unknown as typeof SettingValue,
    metaModel as unknown as typeof SettingsMeta,
    changeModel as unknown as typeof SettingChange,
    sequelize as unknown as Sequelize,
  );

  beforeEach(() => {
    values.clear();
    historyRows.length = 0;
    revision = '0';
  });

  it('stores a valid value, rejects an unknown key, and keeps an empty secret', async () => {
    const saved = await service.write('PORT', '3040', actor);
    expect(saved.revision).toBe(1);
    expect(saved.items.find((item) => item.key === 'PORT')?.value).toBe('3040');
    expect(historyRows).toHaveLength(1);
    expect(historyRows[0]).toMatchObject({
      settingKey: 'PORT',
      secret: false,
      value: '3040',
      valueHash: null,
      actorEmail: 'admin@example.com',
    });

    await expect(service.write('NOT_A_SETTING', '1', actor)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(service.write('PORT', 'nope', actor)).rejects.toBeInstanceOf(BadRequestException);

    const secret = await service.write('API_KEYS', 'alpha,beta', actor);
    expect(secret.revision).toBe(2);
    expect(secret.items.find((item) => item.key === 'API_KEYS')?.value).toBe('••••••••');
    expect(historyRows[1]).toMatchObject({
      settingKey: 'API_KEYS',
      secret: true,
      value: null,
      valueHash: createHash('sha256').update('alpha,beta', 'utf8').digest('hex'),
    });
    expect((await service.reveal('API_KEYS')).value).toBe('alpha,beta');

    const kept = await service.write('API_KEYS', '   ', actor);
    expect(kept.revision).toBe(2);
    expect(historyRows).toHaveLength(2);
    expect((await service.reveal('API_KEYS')).value).toBe('alpha,beta');
  });
});
