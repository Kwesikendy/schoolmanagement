/**
 * Applies all versioned SQL migrations in supabase/migrations/ against DATABASE_URL
 * (Neon, Google Cloud SQL, Railway, Supabase, or local Postgres). Idempotent.
 *
 * Usage: DATABASE_URL="postgresql://..." pnpm db:migrate:prod
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
dotenv.config({ path: path.join(root, 'apps', 'web', '.env.local'), override: false, quiet: true });
dotenv.config({ path: path.join(root, '.env.local'), override: false, quiet: true });

const url = process.env['DATABASE_URL'];
if (!url) {
  console.error('Error: DATABASE_URL is required.');
  process.exit(1);
}

const isRemote = !url.includes('localhost') && !url.includes('127.0.0.1');
const pool = new pg.Pool({
  connectionString: url,
  ...(isRemote ? { ssl: { rejectUnauthorized: false } } : {}),
});

try {
  // Ensure auth/storage/migrations bootstrap exists on vanilla cloud Postgres (e.g. Neon)
  const check = await pool.query("SELECT to_regclass('supabase_migrations.schema_migrations') AS t");
  if (!check.rows[0].t) {
    let bootstrapSql = fs.readFileSync(
      path.join(root, 'tests', 'helpers', 'supabase-pg-bootstrap.sql'),
      'utf8',
    );
    // Managed Postgres (Neon/RDS/Cloud SQL) uses its own owner role (not `postgres`) and disallows BYPASSRLS for non-superusers.
    bootstrapSql = bootstrapSql
      .replace(/CREATE ROLE service_role NOLOGIN NOINHERIT BYPASSRLS;/g, 'CREATE ROLE service_role NOLOGIN NOINHERIT;')
      .replace(/FOR ROLE postgres IN SCHEMA public/g, 'IN SCHEMA public');

    await pool.query(bootstrapSql);
    console.log('[migrate:prod] Applied schema bootstrap.');
  }

  const migDir = path.join(root, 'supabase', 'migrations');
  const files = fs
    .readdirSync(migDir)
    .filter((f) => f.endsWith('.sql'))
    .sort((a, b) => a.localeCompare(b, 'en'));

  let applied = 0;
  for (const file of files) {
    const version = file.split('_')[0] ?? file;
    const exists = await pool.query(
      'SELECT 1 FROM supabase_migrations.schema_migrations WHERE version = $1',
      [version],
    );
    if (exists.rowCount) continue;

    const sql = fs.readFileSync(path.join(migDir, file), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query(
        'INSERT INTO supabase_migrations.schema_migrations (version, name) VALUES ($1, $2)',
        [version, file],
      );
      await client.query('COMMIT');
      console.log(`[migrate:prod] Applied ${file}`);
      applied++;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw new Error(`Migration ${file} failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      client.release();
    }
  }

  const summary = await pool.query(
    "SELECT count(*) AS tables, count(*) FILTER (WHERE rowsecurity) AS rls_tables FROM pg_tables WHERE schemaname = 'public'",
  );
  console.log(
    `[migrate:prod] Done. ${applied} new migration(s) applied. Public tables: ${summary.rows[0].tables} (RLS enabled: ${summary.rows[0].rls_tables}).`,
  );
} finally {
  await pool.end();
}
