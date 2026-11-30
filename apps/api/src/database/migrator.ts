import { Sequelize, type Sequelize as SequelizeType } from 'sequelize';
import { SequelizeStorage, Umzug } from 'umzug';
import * as auditEvents from './migrations/20261130120100-audit-events-immutable';
import * as initUsers from './migrations/20261130120000-init-users';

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
