import type { QueryInterface } from 'sequelize';

const blockChange = `
CREATE OR REPLACE FUNCTION audit_events_block_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only';
END;
$$;
`;

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    CREATE TABLE audit_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      actor_user_id UUID NULL,
      actor_email TEXT NULL,
      action TEXT NOT NULL,
      object_type TEXT NULL,
      object_id TEXT NULL,
      ip TEXT NULL,
      user_agent TEXT NULL,
      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
      prev_hash TEXT NULL,
      hash TEXT NULL
    );
  `);
  await query.sequelize.query(blockChange);
  await query.sequelize.query(`
    CREATE TRIGGER audit_events_immutable
    BEFORE UPDATE OR DELETE ON audit_events
    FOR EACH ROW
    EXECUTE FUNCTION audit_events_block_change();
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('DROP TRIGGER IF EXISTS audit_events_immutable ON audit_events;');
  await query.sequelize.query('DROP FUNCTION IF EXISTS audit_events_block_change();');
  await query.sequelize.query('DROP TABLE IF EXISTS audit_events;');
}
