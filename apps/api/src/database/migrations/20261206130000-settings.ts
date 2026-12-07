import type { QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    CREATE TABLE settings_meta (
      id SMALLINT PRIMARY KEY,
      revision BIGINT NOT NULL
    );
  `);
  await query.sequelize.query(`INSERT INTO settings_meta (id, revision) VALUES (1, 0);`);
  await query.sequelize.query(`
    CREATE TABLE setting_values (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('DROP TABLE IF EXISTS setting_values;');
  await query.sequelize.query('DROP TABLE IF EXISTS settings_meta;');
}
