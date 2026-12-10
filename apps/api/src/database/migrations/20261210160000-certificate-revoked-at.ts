import type { QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    ALTER TABLE certificate_metadata
    ADD COLUMN revoked_at TIMESTAMPTZ NULL;
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    ALTER TABLE certificate_metadata DROP COLUMN IF EXISTS revoked_at;
  `);
}
