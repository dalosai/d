import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { promisify } from 'node:util';
import pg from 'pg';
import { runMigrations } from '../src/database/migrator';
import { requireDatabaseUrl, resetDatabase } from './helpers/integration-app';

const execFileAsync = promisify(execFile);
const scriptPath = path.join(__dirname, '..', 'scripts', 'seed-e2e-operator.cjs');

describe('seed-e2e-operator', () => {
  beforeAll(async () => {
    const databaseUrl = requireDatabaseUrl();
    await resetDatabase(databaseUrl);
    await runMigrations(databaseUrl);
  });

  it('clears external_subject when upserting a local operator', async () => {
    const databaseUrl =
      process.env.DATABASE_URL ?? 'postgresql://cryptoarm:cryptoarm@127.0.0.1:5432/cryptoarm_test';
    const email = `seed-operator-${randomUUID()}@example.com`.toLowerCase();
    const client = new pg.Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      await client.query(
        `INSERT INTO users (id, email, password_hash, role, external_subject, created_at, updated_at, disabled_at)
         VALUES ($1, $2, 'placeholder-hash', 'OPERATOR', 'stale-oidc-subject', NOW(), NOW(), NULL)`,
        [randomUUID(), email],
      );

      await execFileAsync(process.execPath, [scriptPath], {
        cwd: path.join(__dirname, '..'),
        env: {
          ...process.env,
          DATABASE_URL: databaseUrl,
          E2E_OPERATOR_EMAIL: email,
        },
      });

      const result = await client.query<{ external_subject: string | null }>(
        'SELECT external_subject FROM users WHERE email = $1',
        [email],
      );
      expect(result.rows).toHaveLength(1);
      expect(result.rows[0]?.external_subject).toBeNull();
    } finally {
      await client.query('DELETE FROM users WHERE email = $1', [email]);
      await client.end();
    }
  });
});
