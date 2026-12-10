import type { QueryInterface } from 'sequelize';

const auditTruncateGuard = `
CREATE OR REPLACE FUNCTION audit_events_block_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events cannot be truncated';
END;
$$;
`;

const settingChangesTruncateGuard = `
CREATE OR REPLACE FUNCTION setting_changes_block_truncate()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'setting_changes cannot be truncated';
END;
$$;
`;

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(auditTruncateGuard);
  await query.sequelize.query(`
    CREATE TRIGGER audit_events_no_truncate
    BEFORE TRUNCATE ON audit_events
    FOR EACH STATEMENT
    EXECUTE FUNCTION audit_events_block_truncate();
  `);
  await query.sequelize.query(settingChangesTruncateGuard);
  await query.sequelize.query(`
    CREATE TRIGGER setting_changes_no_truncate
    BEFORE TRUNCATE ON setting_changes
    FOR EACH STATEMENT
    EXECUTE FUNCTION setting_changes_block_truncate();
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(
    'DROP TRIGGER IF EXISTS setting_changes_no_truncate ON setting_changes;',
  );
  await query.sequelize.query('DROP FUNCTION IF EXISTS setting_changes_block_truncate();');
  await query.sequelize.query('DROP TRIGGER IF EXISTS audit_events_no_truncate ON audit_events;');
  await query.sequelize.query('DROP FUNCTION IF EXISTS audit_events_block_truncate();');
}
