import { BadRequestException } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import type { Sequelize } from 'sequelize-typescript';
import { hashSettingSecretValue } from './settings-encryption';
import type { SettingChange } from '../database/models/setting-change.model';
import type { SettingValue } from '../database/models/setting-value.model';
import type { SettingsMeta } from '../database/models/settings-meta.model';
import { EventEmitter } from 'node:events';
import { SettingsEncryptionService } from './settings-encryption.service';
import type { SettingsRevisionChange } from './settings-revision-notify';
import type { SettingsRevisionNotifyService } from './settings-revision-notify.service';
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
  const audit = { record: jest.fn(async () => undefined) };
  const encryptionKey = randomBytes(32);
  const encryption = {
    encryptSecret: jest.fn((value: string) => `enc:v1:iv:tag:${value}`),
    decryptSecret: jest.fn((stored: string) => {
      if (stored.startsWith('enc:v1:')) {
        return stored.slice('enc:v1:iv:tag:'.length);
      }
      return stored;
    }),
    hashSecretForAudit: jest.fn((value: string) => hashSettingSecretValue(value, encryptionKey)),
  };

  const revisionEvents = new EventEmitter();
  const revisionNotify = {
    on: (event: 'change', handler: (revision: SettingsRevisionChange) => void) =>
      revisionEvents.on(event, handler),
    off: (event: 'change', handler: (revision: SettingsRevisionChange) => void) =>
      revisionEvents.off(event, handler),
    removeAllListeners: () => revisionEvents.removeAllListeners(),
    notifyInTransaction: jest.fn(async (_transaction: unknown, revision: number) => {
      revisionEvents.emit('change', revision);
    }),
  };

  const service = new SettingsService(
    valueModel as unknown as typeof SettingValue,
    metaModel as unknown as typeof SettingsMeta,
    changeModel as unknown as typeof SettingChange,
    sequelize as unknown as Sequelize,
    audit,
    encryption as unknown as SettingsEncryptionService,
    revisionNotify as unknown as SettingsRevisionNotifyService,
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
    expect(encryption.encryptSecret).toHaveBeenCalledWith('alpha,beta');
    expect(values.get('API_KEYS')?.value).toBe('enc:v1:iv:tag:alpha,beta');
    expect(secret.revision).toBe(2);
    expect(secret.items.find((item) => item.key === 'API_KEYS')?.value).toBe('••••••••');
    expect(historyRows[1]).toMatchObject({
      settingKey: 'API_KEYS',
      secret: true,
      value: null,
      valueHash: hashSettingSecretValue('alpha,beta', encryptionKey),
    });
    expect(historyRows[1].valueHash).not.toBe('alpha,beta');
    expect(encryption.hashSecretForAudit).toHaveBeenCalledWith('alpha,beta');
    expect((await service.reveal('API_KEYS')).value).toBe('alpha,beta');

    const kept = await service.write('API_KEYS', '   ', actor);
    expect(kept.revision).toBe(2);
    expect(historyRows).toHaveLength(2);
    expect((await service.reveal('API_KEYS')).value).toBe('alpha,beta');
  });

  it('builds an effective snapshot with plaintext secrets and catalog apply lists', async () => {
    await service.write('PORT', '3040', actor);
    await service.write('API_KEYS', 'alpha,beta', actor);
    const effective = await service.effectiveConfig();
    expect(effective.revision).toBe(2);
    expect(effective.values).toEqual({ PORT: '3040', API_KEYS: 'alpha,beta' });
    expect(effective.restartRequired).toContain('PORT');
    expect(effective.entrypointRequired).toContain('TRUSTED_LICENSE');
  });

  it('long-poll returns when the revision moves past since', async () => {
    const wait = service.waitForConfigChange(0);
    await service.write('PORT', '3038', actor);
    const effective = await wait;
    expect(effective.revision).toBe(1);
    expect(effective.values.PORT).toBe('3038');
  });
});
