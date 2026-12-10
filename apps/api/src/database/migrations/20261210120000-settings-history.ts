import type { QueryInterface } from 'sequelize';

const blockChange = `
CREATE OR REPLACE FUNCTION setting_changes_block_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'setting_changes is append-only';
END;
$$;
`;

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    CREATE TABLE setting_changes (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      actor_user_id UUID NULL,
      actor_email TEXT NULL,
      setting_key TEXT NOT NULL,
      secret BOOLEAN NOT NULL,
      value TEXT NULL,
      value_hash TEXT NULL
    );
  `);
  await query.sequelize.query(blockChange);
  await query.sequelize.query(`
    CREATE TRIGGER setting_changes_immutable
    BEFORE UPDATE OR DELETE ON setting_changes
    FOR EACH ROW
    EXECUTE FUNCTION setting_changes_block_change();
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(
    'DROP TRIGGER IF EXISTS setting_changes_immutable ON setting_changes;',
  );
  await query.sequelize.query('DROP FUNCTION IF EXISTS setting_changes_block_change();');
  await query.sequelize.query('DROP TABLE IF EXISTS setting_changes;');
}
