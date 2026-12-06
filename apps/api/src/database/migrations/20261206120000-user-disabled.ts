import type { QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('ALTER TABLE users ADD COLUMN disabled_at TIMESTAMPTZ NULL;');
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('ALTER TABLE users DROP COLUMN disabled_at;');
}
