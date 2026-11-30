import { runMigrations } from './migrator';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL is required');
}

runMigrations(databaseUrl).catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
