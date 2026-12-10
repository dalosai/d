import type { QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    CREATE UNIQUE INDEX audit_events_server_event_id
    ON audit_events (object_id)
    WHERE object_type = 'server.event';
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('DROP INDEX IF EXISTS audit_events_server_event_id;');
}
