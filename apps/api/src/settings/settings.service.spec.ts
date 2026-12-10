import { BadRequestException } from '@nestjs/common';
import type { Sequelize } from 'sequelize-typescript';
import type { SettingValue } from '../database/models/setting-value.model';
import type { SettingsMeta } from '../database/models/settings-meta.model';
import { SettingsService } from './settings.service';

describe('SettingsService', () => {
  const values = new Map<string, { key: string; value: string }>();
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
  const sequelize = {
    transaction: async <T>(work: (transaction: { LOCK: { UPDATE: string } }) => Promise<T>) =>
      work({ LOCK: { UPDATE: 'UPDATE' } }),
  };
  const service = new SettingsService(
    valueModel as unknown as typeof SettingValue,
    metaModel as unknown as typeof SettingsMeta,
    sequelize as unknown as Sequelize,
  );

  beforeEach(() => {
    values.clear();
    revision = '0';
  });

  it('stores a valid value, rejects an unknown key, and keeps an empty secret', async () => {
    const saved = await service.write('PORT', '3040');
    expect(saved.revision).toBe(1);
    expect(saved.items.find((item) => item.key === 'PORT')?.value).toBe('3040');

    await expect(service.write('NOT_A_SETTING', '1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.write('PORT', 'nope')).rejects.toBeInstanceOf(BadRequestException);

    const secret = await service.write('API_KEYS', 'alpha,beta');
    expect(secret.revision).toBe(2);
    expect(secret.items.find((item) => item.key === 'API_KEYS')?.value).toBe('••••••••');
    expect((await service.reveal('API_KEYS')).value).toBe('alpha,beta');

    const kept = await service.write('API_KEYS', '   ');
    expect(kept.revision).toBe(2);
    expect((await service.reveal('API_KEYS')).value).toBe('alpha,beta');
  });

  it('builds an effective snapshot with plaintext secrets and catalog apply lists', async () => {
    await service.write('PORT', '3040');
    await service.write('API_KEYS', 'alpha,beta');
    const effective = await service.effectiveConfig();
    expect(effective.revision).toBe(2);
    expect(effective.values).toEqual({ PORT: '3040', API_KEYS: 'alpha,beta' });
    expect(effective.restartRequired).toContain('PORT');
    expect(effective.entrypointRequired).toContain('TRUSTED_LICENSE');
  });

  it('long-poll returns when the revision moves past since', async () => {
    const wait = service.waitForConfigChange(0);
    await service.write('PORT', '3038');
    const effective = await wait;
    expect(effective.revision).toBe(1);
    expect(effective.values.PORT).toBe('3038');
  });
});
