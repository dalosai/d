import type { QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;');
  await query.sequelize.query('ALTER TABLE users ADD COLUMN external_subject TEXT UNIQUE;');
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('ALTER TABLE users DROP COLUMN external_subject;');
  await query.sequelize.query('ALTER TABLE users ALTER COLUMN password_hash SET NOT NULL;');
}
