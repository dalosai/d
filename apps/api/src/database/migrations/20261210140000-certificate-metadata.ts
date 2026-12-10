import type { QueryInterface } from 'sequelize';

export async function up({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query(`
    CREATE TABLE certificate_metadata (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      store TEXT NOT NULL CHECK (store IN ('ROOT', 'CA', 'MY')),
      subject TEXT NOT NULL,
      issuer TEXT NOT NULL,
      serial TEXT NOT NULL,
      thumbprint_sha1 TEXT NOT NULL,
      thumbprint_sha256 TEXT NOT NULL,
      signature_algorithm_oid TEXT NOT NULL,
      not_before TIMESTAMPTZ NOT NULL,
      not_after TIMESTAMPTZ NOT NULL,
      key_usage JSONB NOT NULL DEFAULT '[]'::jsonb,
      has_private_key BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (store, thumbprint_sha1)
    );
  `);
  await query.sequelize.query(`
    CREATE INDEX certificate_metadata_not_after_idx ON certificate_metadata (not_after);
  `);
  await query.sequelize.query(`
    CREATE INDEX certificate_metadata_subject_lower_idx ON certificate_metadata (LOWER(subject));
  `);
  await query.sequelize.query(`
    CREATE INDEX certificate_metadata_serial_lower_idx ON certificate_metadata (LOWER(serial));
  `);
}

export async function down({ context: query }: { context: QueryInterface }): Promise<void> {
  await query.sequelize.query('DROP TABLE IF EXISTS certificate_metadata;');
}
