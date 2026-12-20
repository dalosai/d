import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/sequelize';
import { EventEmitter } from 'node:events';
import pg from 'pg';
import type { Transaction } from 'sequelize';
import { Sequelize } from 'sequelize-typescript';
import { AppConfigService } from '../config/app-config.service';
import {
  SETTINGS_CHANGED_CHANNEL,
  encodeSettingsChangedPayload,
  parseSettingsChangedPayload,
  type SettingsRevisionChange,
} from './settings-revision-notify';

const INITIAL_RECONNECT_MS = 250;
const MAX_RECONNECT_MS = 30_000;

@Injectable()
export class SettingsRevisionNotifyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SettingsRevisionNotifyService.name);
  private readonly revisionEvents = new EventEmitter();
  private client: pg.Client | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private reconnectDelayMs = INITIAL_RECONNECT_MS;
  private stopped = false;
  private connectionLost = false;
  private listenLoop: Promise<void> | null = null;

  constructor(
    private readonly config: AppConfigService,
    @InjectConnection() private readonly sequelize: Sequelize,
  ) {
    this.revisionEvents.setMaxListeners(0);
  }

  onModuleInit(): void {
    this.stopped = false;
    this.listenLoop = this.runListenLoop();
  }

  async onModuleDestroy(): Promise<void> {
    await this.shutdown();
  }

  on(event: 'change', handler: (revision: SettingsRevisionChange) => void): void {
    this.revisionEvents.on(event, handler);
  }

  off(event: 'change', handler: (revision: SettingsRevisionChange) => void): void {
    this.revisionEvents.off(event, handler);
  }

  removeAllListeners(): void {
    this.revisionEvents.removeAllListeners();
  }

  async notifyInTransaction(transaction: Transaction, revision: number): Promise<void> {
    await this.sequelize.query('SELECT pg_notify($1, $2)', {
      bind: [SETTINGS_CHANGED_CHANNEL, encodeSettingsChangedPayload(revision)],
      transaction,
    });
  }

  protected createListenClient(): pg.Client {
    return new pg.Client({ connectionString: this.config.env.DATABASE_URL });
  }

  private async shutdown(): Promise<void> {
    if (this.stopped) {
      return;
    }
    this.stopped = true;
    this.clearReconnectTimer();
    this.removeAllListeners();
    const client = this.client;
    this.client = null;
    if (client) {
      this.detachClient(client);
      try {
        await client.query(`UNLISTEN ${SETTINGS_CHANGED_CHANNEL}`);
      } catch (error) {
        this.logger.debug(`UNLISTEN during shutdown: ${String(error)}`);
      }
      try {
        await client.end();
      } catch (error) {
        this.logger.debug(`LISTEN client end during shutdown: ${String(error)}`);
      }
    }
    if (this.listenLoop) {
      await this.listenLoop.catch(() => undefined);
      this.listenLoop = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer !== null) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    if (this.stopped) {
      return;
    }
    this.clearReconnectTimer();
    const delay = this.reconnectDelayMs;
    this.reconnectDelayMs = Math.min(this.reconnectDelayMs * 2, MAX_RECONNECT_MS);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.stopped) {
        void this.runListenLoop();
      }
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private async runListenLoop(): Promise<void> {
    if (this.stopped) {
      return;
    }
    await this.closeClient();

    const client = this.createListenClient();
    this.client = client;

    client.on('notification', (message) => {
      if (message.channel !== SETTINGS_CHANGED_CHANNEL) {
        return;
      }
      const revision = parseSettingsChangedPayload(message.payload ?? null);
      this.revisionEvents.emit('change', revision);
    });

    client.on('error', (error) => {
      this.logger.warn(`SETTINGS_CHANGED LISTEN client error: ${error.message}`);
      if (!this.stopped) {
        this.connectionLost = true;
        this.scheduleReconnect();
      }
    });

    client.on('end', () => {
      if (!this.stopped) {
        this.logger.warn('SETTINGS_CHANGED LISTEN connection ended; reconnecting');
        this.connectionLost = true;
        this.scheduleReconnect();
      }
    });

    try {
      await client.connect();
      await client.query(`LISTEN ${SETTINGS_CHANGED_CHANNEL}`);
      this.reconnectDelayMs = INITIAL_RECONNECT_MS;
      if (this.connectionLost) {
        this.connectionLost = false;
        this.revisionEvents.emit('change', 'wake');
      }
      this.logger.log(`Listening for Postgres NOTIFY on channel ${SETTINGS_CHANGED_CHANNEL}`);
    } catch (error) {
      this.logger.warn(
        `Failed to LISTEN on ${SETTINGS_CHANGED_CHANNEL}: ${error instanceof Error ? error.message : String(error)}`,
      );
      if (!this.stopped) {
        this.scheduleReconnect();
      }
    }
  }

  private async closeClient(): Promise<void> {
    const client = this.client;
    this.client = null;
    if (!client) {
      return;
    }
    this.detachClient(client);
    try {
      await client.end();
    } catch {
      // ignore
    }
  }

  private detachClient(client: pg.Client): void {
    client.removeAllListeners();
    client.on('error', () => {});
  }
}
