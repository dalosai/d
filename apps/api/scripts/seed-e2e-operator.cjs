const { randomUUID } = require('node:crypto');
const argon2 = require('argon2');
const pg = require('pg');

const databaseUrl =
  process.env.DATABASE_URL ?? 'postgresql://cryptoarm:cryptoarm@127.0.0.1:5432/cryptoarm_test';
const email = (process.env.E2E_OPERATOR_EMAIL ?? 'operator@example.com').toLowerCase();
const password = process.env.E2E_OPERATOR_PASSWORD ?? 'Operator123!';

async function main() {
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(
      `INSERT INTO users (id, email, password_hash, role, created_at, updated_at, disabled_at)
       VALUES ($1, $2, $3, 'OPERATOR', NOW(), NOW(), NULL)
       ON CONFLICT (email) DO UPDATE SET
         password_hash = EXCLUDED.password_hash,
         role = 'OPERATOR',
         external_subject = NULL,
         disabled_at = NULL,
         updated_at = NOW()`,
      [randomUUID(), email, passwordHash],
    );
  } finally {
    await client.end();
  }
}

void main();
