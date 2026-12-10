import { Sequelize, type Sequelize as SequelizeType } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import * as auditEvents from './migrations/20261130120100-audit-events-immutable';
import * as initUsers from './migrations/20261130120000-init-users';
import * as oidcUsers from './migrations/20261130140000-oidc-users';
import * as userDisabled from './migrations/20261206120000-user-disabled';
import * as settings from './migrations/20261206130000-settings';
import * as settingsHistory from './migrations/20261210120000-settings-history';
import * as certificateMetadata from './migrations/20261210140000-certificate-metadata';
import * as certificateRevokedAt from './migrations/20261210160000-certificate-revoked-at';
import * as auditTruncateGuard from './migrations/20261210180000-audit-truncate-guard';
import * as serverEventDedup from './migrations/20261210190000-server-event-dedup';
import * as refreshTokens from './migrations/20261130130000-refresh-tokens';

export function createSequelize(databaseUrl: string): SequelizeType {
  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
  });
}

export function createMigrator(sequelize: SequelizeType) {
  return new Umzug({
    migrations: [
      {
        name: '20261130120000-init-users',
        up: initUsers.up,
        down: initUsers.down,
      },
      {
        name: '20261130120100-audit-events-immutable',
        up: auditEvents.up,
        down: auditEvents.down,
      },
      {
        name: '20261130130000-refresh-tokens',
        up: refreshTokens.up,
        down: refreshTokens.down,
      },
      {
        name: '20261130140000-oidc-users',
        up: oidcUsers.up,
        down: oidcUsers.down,
      },
      {
        name: '20261206120000-user-disabled',
        up: userDisabled.up,
        down: userDisabled.down,
      },
      {
        name: '20261206130000-settings',
        up: settings.up,
        down: settings.down,
      },
      {
        name: '20261210120000-settings-history',
        up: settingsHistory.up,
        down: settingsHistory.down,
      },
      {
        name: '20261210140000-certificate-metadata',
        up: certificateMetadata.up,
        down: certificateMetadata.down,
      },
      {
        name: '20261210160000-certificate-revoked-at',
        up: certificateRevokedAt.up,
        down: certificateRevokedAt.down,
      },
      {
        name: '20261210180000-audit-truncate-guard',
        up: auditTruncateGuard.up,
        down: auditTruncateGuard.down,
      },
      {
        name: '20261210190000-server-event-dedup',
        up: serverEventDedup.up,
        down: serverEventDedup.down,
      },
    ],
    context: sequelize.getQueryInterface(),
    storage: new SequelizeStorage({ sequelize }),
    logger: console,
  });
}

export async function runMigrations(databaseUrl: string): Promise<void> {
  const sequelize = createSequelize(databaseUrl);
  try {
    await sequelize.authenticate();
    await createMigrator(sequelize).up();
  } finally {
    await sequelize.close();
  }
}
