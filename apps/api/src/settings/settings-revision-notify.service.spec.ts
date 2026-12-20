import { EventEmitter } from 'node:events';
import type { Sequelize } from 'sequelize-typescript';
import { AppConfigService } from '../config/app-config.service';
import { SETTINGS_CHANGED_CHANNEL } from './settings-revision-notify';
import { SettingsRevisionNotifyService } from './settings-revision-notify.service';

class MockPgClient extends EventEmitter {
  connect = jest.fn(async () => undefined);
  query = jest.fn(async () => undefined);
  end = jest.fn(async () => undefined);
}

describe('SettingsRevisionNotifyService', () => {
  const config = {
    env: { DATABASE_URL: 'postgresql://example' },
  } as AppConfigService;
  const sequelize = {
    query: jest.fn(async () => undefined),
  } as unknown as Sequelize;

  function createService(client: MockPgClient): SettingsRevisionNotifyService {
    const service = new SettingsRevisionNotifyService(config, sequelize);
    jest
      .spyOn(service, 'createListenClient')
      .mockReturnValue(client as unknown as import('pg').Client);
    return service;
  }

  afterEach(() => {
    jest.clearAllTimers();
    jest.useRealTimers();
  });

  it('dispatches NOTIFY payloads to local subscribers', async () => {
    const client = new MockPgClient();
    const service = createService(client);
    const handler = jest.fn();
    service.on('change', handler);

    service.onModuleInit();
    await client.connect.mock.results[0]?.value;
    await client.query.mock.results[0]?.value;

    client.emit('notification', {
      channel: SETTINGS_CHANGED_CHANNEL,
      payload: '{"revision":7}',
    });
    expect(handler).toHaveBeenCalledWith(7);

    await service.onModuleDestroy();
    expect(client.end).toHaveBeenCalled();
  });

  it('schedules reconnect with backoff after connection loss and stops on destroy', async () => {
    jest.useFakeTimers();
    const service = new SettingsRevisionNotifyService(config, sequelize);
    const clients: MockPgClient[] = [];
    jest.spyOn(service, 'createListenClient').mockImplementation(() => {
      const next = new MockPgClient();
      clients.push(next);
      return next as unknown as import('pg').Client;
    });

    const wakeHandler = jest.fn();
    service.on('change', wakeHandler);

    service.onModuleInit();
    for (let i = 0; i < 3; i += 1) {
      await Promise.resolve();
    }

    const first = clients[0];
    first.emit('end');

    jest.advanceTimersByTime(250);
    for (let i = 0; i < 5; i += 1) {
      await Promise.resolve();
    }

    expect(clients.length).toBeGreaterThan(1);
    expect(clients[1].connect).toHaveBeenCalled();
    expect(wakeHandler).toHaveBeenCalledWith('wake');

    await service.onModuleDestroy();
    jest.runOnlyPendingTimers();
    const connectsBeforeDestroy = clients[clients.length - 1].connect.mock.calls.length;
    jest.advanceTimersByTime(30_000);
    await Promise.resolve();
    expect(clients[clients.length - 1].connect.mock.calls.length).toBe(connectsBeforeDestroy);
  });

  it('calls pg_notify inside the caller transaction', async () => {
    const client = new MockPgClient();
    const service = createService(client);
    const transaction = { id: 'tx' };
    await service.notifyInTransaction(transaction as never, 11);
    expect(sequelize.query).toHaveBeenCalledWith('SELECT pg_notify($1, $2)', {
      bind: [SETTINGS_CHANGED_CHANNEL, '{"revision":11}'],
      transaction,
    });
    await service.onModuleDestroy();
  });
});
